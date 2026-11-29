import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// Restricted offline runtime shared by the Edge contract and browser fixtures.
export function edgeHandler(fn, env, createClient, modules = {}) {
  const root = fileURLToPath(new URL('../supabase/functions/', import.meta.url));
  let handler;
  function load(file) {
    const source = fs.readFileSync(file, 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022} });
    const exports = {};
    const serve = fn => { handler = fn; };
    vm.runInNewContext(outputText, {
      exports, console, Response, URL, URLSearchParams, Deno:{serve, env:{get:name => env.get(name)}},
      require(spec) {
        if (spec.startsWith('.')) return load(path.resolve(path.dirname(file), spec));
        if (spec.startsWith('https://deno.land/std@') && spec.endsWith('/http/server.ts')) return {serve};
        if (spec.startsWith('https://esm.sh/@supabase/supabase-js@')) return {createClient};
        if (spec in modules) return modules[spec];
        throw Error('Unconfigured module ' + spec);
      },
    }, {filename:file});
    return exports;
  }
  load(path.join(root, fn, 'index.ts'));
  return handler;
}
