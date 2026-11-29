import {build} from 'esbuild';
// CommonJS keeps Next's shared server imports compatible outside a Next request.
await build({entryPoints:['scripts/automation-worker.ts'],outfile:'worker/automation-worker.cjs',bundle:true,packages:'external',platform:'node',target:'node24',format:'cjs',minify:false,sourcemap:false});
console.log('Automation worker bundle ready');
