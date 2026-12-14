-- Run only inside the preflight's read-only catalog transaction.
WITH relations AS (
  SELECT c.*, format('%I.%I', n.nspname, c.relname) AS path, n.nspname AS schema_name
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('public', 'queue_private', 'calendar_private', 'auth') AND c.relkind IN ('r','p','v','m','S','f')
), inventory(kind, name, definition) AS (
  SELECT 'schema', quote_ident(nspname), jsonb_build_array(pg_get_userbyid(nspowner), nspacl)
  FROM pg_namespace WHERE nspname IN ('public','queue_private', 'calendar_private','auth')
  UNION ALL
  SELECT 'relation', path, jsonb_build_array(relkind, relrowsecurity, relforcerowsecurity, relreplident,
    pg_get_userbyid(relowner), relacl, reloptions, CASE WHEN relkind IN ('v','m') THEN pg_get_viewdef(oid) END)
  FROM relations WHERE schema_name <> 'auth'
  UNION ALL
  SELECT 'column', r.path || '.' || quote_ident(a.attname), jsonb_build_array(a.attnum, format_type(a.atttypid,a.atttypmod),
    a.attnotnull, a.attidentity, a.attgenerated, a.attacl, pg_get_expr(d.adbin,d.adrelid))
  FROM relations r JOIN pg_attribute a ON a.attrelid=r.oid
    LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
  WHERE a.attnum>0 AND NOT a.attisdropped AND r.schema_name <> 'auth'
  UNION ALL
  SELECT 'constraint', r.path || '.' || quote_ident(c.conname), jsonb_build_array(pg_get_constraintdef(c.oid),c.convalidated)
  FROM pg_constraint c JOIN relations r ON r.oid=c.conrelid WHERE r.schema_name <> 'auth'
  UNION ALL
  SELECT 'index', i.indexrelid::regclass::text, jsonb_build_array(pg_get_indexdef(i.indexrelid),i.indisvalid,i.indisready)
  FROM pg_index i JOIN relations r ON r.oid=i.indrelid WHERE r.schema_name <> 'auth'
  UNION ALL
  SELECT 'policy', r.path || '.' || quote_ident(p.polname), jsonb_build_array(p.polcmd, p.polpermissive,
    ARRAY(SELECT CASE WHEN role_id=0 THEN 'PUBLIC' ELSE pg_get_userbyid(role_id)::text END
          FROM unnest(p.polroles) role_id ORDER BY 1), pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))
  FROM pg_policy p JOIN relations r ON r.oid=p.polrelid WHERE r.schema_name <> 'auth'
  UNION ALL
  SELECT 'trigger', r.path || '.' || quote_ident(t.tgname), jsonb_build_array(t.tgenabled,pg_get_triggerdef(t.oid))
  FROM pg_trigger t JOIN relations r ON r.oid=t.tgrelid WHERE NOT t.tgisinternal
  UNION ALL
  SELECT 'routine', p.oid::regprocedure::text, jsonb_build_array(pg_get_functiondef(p.oid),
    pg_get_userbyid(p.proowner), p.proacl, p.prosecdef, p.proconfig)
  FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname IN ('public','queue_private', 'calendar_private') AND p.prokind IN ('f','p','w')
  UNION ALL
  SELECT 'enum', t.oid::regtype::text, jsonb_agg(e.enumlabel ORDER BY e.enumsortorder)
  FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace JOIN pg_enum e ON e.enumtypid=t.oid
  WHERE n.nspname IN ('public','queue_private', 'calendar_private') GROUP BY t.oid
  UNION ALL
  SELECT 'default grants', format('%I/%I/%s',pg_get_userbyid(d.defaclrole),coalesce(n.nspname,'*'),d.defaclobjtype),
    to_jsonb(d.defaclacl)
  FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid=d.defaclnamespace
  WHERE d.defaclnamespace=0 OR n.nspname IN ('public','queue_private', 'calendar_private','auth')
  UNION ALL
  SELECT 'api role', rolname, jsonb_build_array(rolsuper,rolinherit,rolbypassrls,rolcanlogin)
  FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','authenticator')
  UNION ALL
  SELECT 'extension', e.extname, jsonb_build_array(e.extversion,n.nspname)
  FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
  UNION ALL
  SELECT 'publication', pubname, jsonb_build_array(puballtables,pubinsert,pubupdate,pubdelete,pubtruncate,pubviaroot)
  FROM pg_publication WHERE pubname='supabase_realtime'
  UNION ALL
  SELECT 'published table', format('%I.%I',schemaname,tablename), jsonb_build_array(attnames,rowfilter)
  FROM pg_publication_tables WHERE pubname='supabase_realtime'
)
-- Routine digest includes owner and ACL. A separate function-definition
-- fingerprint lets the offline service gate identify the reviewed code
-- independently of environment-specific ownership and default grants.
SELECT kind, name, encode(sha256(convert_to(definition::text, 'UTF8')),'hex') AS digest,
  CASE WHEN kind='routine' THEN encode(sha256(convert_to(definition->>0,'UTF8')),'hex') END AS source_digest
FROM inventory ORDER BY kind COLLATE "C", name COLLATE "C";
