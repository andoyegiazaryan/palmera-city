// Copies the pinned Three.js files into vendor/. Run after changing the version in package.json.
import { cp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const three = 'node_modules/three/';
const files = {
  'build/three.module.js': 'three.module.js',
  'build/three.core.js': 'three.core.js',
  LICENSE: 'LICENSE',
};
for (const file of [
  'loaders/GLTFLoader.js', 'loaders/KTX2Loader.js', 'loaders/HDRLoader.js',
  'utils/BufferGeometryUtils.js', 'utils/SkeletonUtils.js', 'utils/WorkerPool.js',
  'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/UnrealBloomPass.js', 'postprocessing/OutputPass.js',
  'postprocessing/Pass.js', 'postprocessing/ShaderPass.js', 'postprocessing/MaskPass.js',
  'shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/OutputShader.js',
  'libs/ktx-parse.module.js', 'libs/zstddec.module.js', 'libs/meshopt_decoder.module.js',
  'libs/basis/basis_transcoder.js', 'libs/basis/basis_transcoder.wasm', 'math/ColorSpaces.js',
]) files[`examples/jsm/${file}`] = `addons/${file}`;

for (const [from, to] of Object.entries(files)) {
  await mkdir(dirname(`vendor/${to}`), { recursive: true });
  await cp(three + from, `vendor/${to}`);
}
const { version } = JSON.parse(await readFile(`${three}package.json`, 'utf8'));
await writeFile('vendor/VERSION', `three ${version}\n`);
