import {build} from 'esbuild';
await build({entryPoints:['scripts/csv-worker.ts'],outfile:'worker/csv-worker.cjs',bundle:true,packages:'external',platform:'node',target:'node24',format:'cjs',minify:false,sourcemap:false});
console.log('CSV worker bundle ready');
