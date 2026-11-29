import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Decode the actual checked-in publication through PostgreSQL's pgoutput plugin.
// Inspect only the operation tag and relation OID. Appointment values stay in PG.
export async function verifyPublication(pool) {
  const pub = await pool.query(`SELECT tablename, attnames::text[] AS columns FROM pg_publication_tables
    WHERE pubname='supabase_realtime' AND schemaname='public' ORDER BY tablename`);
  assert.deepEqual(pub.rows.map(r=>r.tablename),['appointments','queue_revisions']);
  assert.deepEqual(pub.rows[1].columns,['location_id','revision']);
  const reader=await pool.connect();
  const site=randomUUID(),service=randomUUID();
  try {
    await reader.query("SELECT pg_create_logical_replication_slot('queueflow_publication','pgoutput',true)");
    await pool.query("INSERT INTO locations VALUES ($1,'WAL fixture','Lane','open',3,1,0)",[site]);
    await pool.query("INSERT INTO services(id,name,location_id,duration) VALUES ($1,'WAL service',$2,9)",[service,site]);
    const {rows:[{id}]}=await pool.query(`SELECT (public_create_appointment(
      'Publication','Fixture','2025550185',p_location_id=>$1,p_service_id=>$2)->>'appointment_id')::uuid AS id`,[site,service]);
    const writer=await pool.connect();
    try {
      await writer.query('BEGIN');
      await writer.query('SELECT public_check_in($1)',[id]);
    } finally { await writer.query('ROLLBACK'); writer.release(); }
    await pool.query('SELECT public_check_in($1)',[id]);
    const parsed=await reader.query(`SELECT chr(get_byte(data,0)) AS operation
      FROM pg_logical_slot_get_binary_changes('queueflow_publication',NULL,NULL,'proto_version','1',
        'publication_names','supabase_realtime') WITH ORDINALITY AS messages(lsn,xid,data,seq)
      WHERE get_byte(data,0) IN (73,85,68)
        AND substring(data FROM 2 FOR 4) = int4send('public.queue_revisions'::regclass::oid::int)
      ORDER BY seq`);
    assert.deepEqual(parsed.rows,[{operation:'I'},{operation:'U'}]);
    assert.equal((await pool.query('SELECT revision FROM queue_revisions WHERE location_id=$1',[site])).rows[0].revision,'2');
    console.log('PASS native pgoutput decoded committed revision insert/update and excluded rollback on the configured publication');
  } finally { reader.release(true); }

  // An edit to a service with NULL location must reach both offices that use it.
  const second = randomUUID(), idle = randomUUID();
  await pool.query("INSERT INTO locations VALUES ($1,'Second WAL office','Lane','open',3,1,0),($2,'Idle office','Lane','open',3,1,0)",[second,idle]);
  await pool.query('UPDATE services SET location_id=NULL WHERE id=$1',[service]);
  await pool.query("SELECT public_create_appointment('Shared','Fixture','2025550186',p_location_id=>$1,p_service_id=>$2,p_check_in=>true)",[second,service]);
  await pool.query('UPDATE services SET duration=duration+1 WHERE id=$1',[service]);
  await pool.query('UPDATE services SET duration=duration WHERE id=$1',[service]);
  const revisions = await pool.query('SELECT location_id,revision FROM queue_revisions WHERE location_id=ANY($1::uuid[])',[[site,second,idle]]);
  assert.deepEqual(Object.fromEntries(revisions.rows.map(r=>[r.location_id,r.revision])),{[site]:'3',[second]:'2'});
  console.log('PASS shared-service duration edit signaled both affected offices once and skipped the idle office');
}
