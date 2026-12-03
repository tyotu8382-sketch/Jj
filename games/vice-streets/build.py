"""Pack src/*.js + Blender models into one playable HTML file: dist/Vice_Streets.html"""
import glob, os, sys
here = os.path.dirname(os.path.abspath(__file__))
models = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, 'models.json')
J = 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/'
post = '\n'.join(f'<script src="{J}{p}"></script>' for p in [
    'shaders/CopyShader.js', 'shaders/LuminosityHighPassShader.js', 'shaders/GammaCorrectionShader.js',
    'postprocessing/EffectComposer.js', 'postprocessing/RenderPass.js', 'postprocessing/ShaderPass.js',
    'postprocessing/MaskPass.js', 'postprocessing/UnrealBloomPass.js'])
html = open(os.path.join(here, 'src/index.html')).read()
game = '\n'.join(open(f).read() for f in sorted(glob.glob(os.path.join(here, 'src/*.js'))))
html = html.replace('<!--POSTFX-->', post).replace('/*MODELS*/', open(models).read()).replace('/*GAME*/', game)
os.makedirs(os.path.join(here, 'dist'), exist_ok=True)
out = os.path.join(here, 'dist/Vice_Streets.html'); open(out, 'w').write(html)
print(out, len(html) // 1024, 'KB')
