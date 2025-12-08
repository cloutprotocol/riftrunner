import * as THREE from 'three';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { GodRaysFakeSunShader, GodRaysDepthMaskShader, GodRaysCombineShader, GodRaysGenerateShader } from 'three/addons/shaders/GodRaysShader.js';

export class GodRaysPass extends Pass {
    constructor(scene, camera, sunPosition, params = {}) {
        super();

        this.scene = scene;
        this.camera = camera;
        this.sunPosition = sunPosition;

        this.bgColor = params.bgColor || 0x000511;
        this.sunColor = params.sunColor || 0xffee00;
        this.fGodRayIntensity = params.intensity || 0.75;

        // Render Targets
        const pars = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
        this.rtTextureColors = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, pars);
        this.rtTextureDepth = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, pars);
        this.rtTextureDepthMask = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, pars);

        const godrayRenderTargetResolutionMultiplier = 1.0 / 4.0;
        this.rtTextureGodRays1 = new THREE.WebGLRenderTarget(window.innerWidth * godrayRenderTargetResolutionMultiplier, window.innerHeight * godrayRenderTargetResolutionMultiplier, pars);
        this.rtTextureGodRays2 = new THREE.WebGLRenderTarget(window.innerWidth * godrayRenderTargetResolutionMultiplier, window.innerHeight * godrayRenderTargetResolutionMultiplier, pars);

        // Materials
        this.materialDepth = new THREE.MeshDepthMaterial();

        const godraysMaskShader = GodRaysDepthMaskShader;
        this.godrayMaskUniforms = THREE.UniformsUtils.clone(godraysMaskShader.uniforms);
        this.materialGodraysDepthMask = new THREE.ShaderMaterial({
            uniforms: this.godrayMaskUniforms,
            vertexShader: godraysMaskShader.vertexShader,
            fragmentShader: godraysMaskShader.fragmentShader
        });

        const godraysGenShader = GodRaysGenerateShader;
        this.godrayGenUniforms = THREE.UniformsUtils.clone(godraysGenShader.uniforms);
        this.materialGodraysGenerate = new THREE.ShaderMaterial({
            uniforms: this.godrayGenUniforms,
            vertexShader: godraysGenShader.vertexShader,
            fragmentShader: godraysGenShader.fragmentShader
        });

        const godraysCombineShader = GodRaysCombineShader;
        this.godrayCombineUniforms = THREE.UniformsUtils.clone(godraysCombineShader.uniforms);
        this.materialGodraysCombine = new THREE.ShaderMaterial({
            uniforms: this.godrayCombineUniforms,
            vertexShader: godraysCombineShader.vertexShader,
            fragmentShader: godraysCombineShader.fragmentShader
        });

        const godraysFakeSunShader = GodRaysFakeSunShader;
        this.godraysFakeSunUniforms = THREE.UniformsUtils.clone(godraysFakeSunShader.uniforms);
        this.materialGodraysFakeSun = new THREE.ShaderMaterial({
            uniforms: this.godraysFakeSunUniforms,
            vertexShader: godraysFakeSunShader.vertexShader,
            fragmentShader: godraysFakeSunShader.fragmentShader
        });

        this.godraysFakeSunUniforms.bgColor.value.setHex(this.bgColor);
        this.godraysFakeSunUniforms.sunColor.value.setHex(this.sunColor);
        this.godrayCombineUniforms.fGodRayIntensity.value = this.fGodRayIntensity;

        // Quad for rendering
        this.fsQuad = new FullScreenQuad(null);

        // Helper vectors
        this.clipPosition = new THREE.Vector4();
        this.screenSpacePosition = new THREE.Vector3();
    }

    render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
        this.godraysFakeSunUniforms['fAspect'].value = window.innerWidth / window.innerHeight;

        this.clipPosition.x = this.sunPosition.x;
        this.clipPosition.y = this.sunPosition.y;
        this.clipPosition.z = this.sunPosition.z;
        this.clipPosition.w = 1;

        this.clipPosition.applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);

        this.clipPosition.x /= this.clipPosition.w;
        this.clipPosition.y /= this.clipPosition.w;

        this.screenSpacePosition.x = (this.clipPosition.x + 1) / 2;
        this.screenSpacePosition.y = (this.clipPosition.y + 1) / 2;
        this.screenSpacePosition.z = this.clipPosition.z;

        this.godrayGenUniforms['vSunPositionScreenSpace'].value.copy(this.screenSpacePosition);
        // this.godraysFakeSunUniforms['vSunPositionScreenSpace'].value.copy(this.screenSpacePosition); // Not used

        // 1. Render Depth (Keep this, needed for occlusion mask)
        this.scene.overrideMaterial = this.materialDepth;
        renderer.setRenderTarget(this.rtTextureDepth);
        renderer.clear();
        renderer.render(this.scene, this.camera);
        this.scene.overrideMaterial = null;

        // 2. Depth Mask
        this.godrayMaskUniforms['tInput'].value = this.rtTextureDepth.texture;
        renderer.setRenderTarget(this.rtTextureDepthMask);
        this.fsQuad.material = this.materialGodraysDepthMask;
        this.fsQuad.render(renderer);

        // 3. Blur Passes
        const filterLen = 1.0;
        const TAPS_PER_PASS = 6.0;

        // Pass 1
        this.filterGodRays(renderer, this.rtTextureDepthMask.texture, this.rtTextureGodRays2, this.getStepSize(filterLen, TAPS_PER_PASS, 1.0));
        // Pass 2
        this.filterGodRays(renderer, this.rtTextureGodRays2.texture, this.rtTextureGodRays1, this.getStepSize(filterLen, TAPS_PER_PASS, 2.0));
        // Pass 3
        this.filterGodRays(renderer, this.rtTextureGodRays1.texture, this.rtTextureGodRays2, this.getStepSize(filterLen, TAPS_PER_PASS, 3.0));

        // 4. Composite
        // Use readBuffer (Scene Colors) instead of rtTextureColors
        this.godrayCombineUniforms['tColors'].value = readBuffer.texture;
        this.godrayCombineUniforms['tGodRays'].value = this.rtTextureGodRays2.texture;

        if (this.renderToScreen) {
            renderer.setRenderTarget(null);
        } else {
            renderer.setRenderTarget(writeBuffer);
        }

        this.fsQuad.material = this.materialGodraysCombine;
        this.fsQuad.render(renderer);
    }

    getStepSize(filterLen, tapsPerPass, pass) {
        return filterLen * Math.pow(tapsPerPass, -pass);
    }

    filterGodRays(renderer, inputTex, renderTarget, stepSize) {
        this.godrayGenUniforms['fStepSize'].value = stepSize;
        this.godrayGenUniforms['tInput'].value = inputTex;
        renderer.setRenderTarget(renderTarget);
        this.fsQuad.material = this.materialGodraysGenerate;
        this.fsQuad.render(renderer);
    }

    setSize(width, height) {
        this.rtTextureColors.setSize(width, height);
        this.rtTextureDepth.setSize(width, height);
        this.rtTextureDepthMask.setSize(width, height);
        const godrayRenderTargetResolutionMultiplier = 1.0 / 4.0;
        this.rtTextureGodRays1.setSize(width * godrayRenderTargetResolutionMultiplier, height * godrayRenderTargetResolutionMultiplier);
        this.rtTextureGodRays2.setSize(width * godrayRenderTargetResolutionMultiplier, height * godrayRenderTargetResolutionMultiplier);
    }
}

const _camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const _geometry = new THREE.PlaneGeometry(2, 2);

class FullScreenQuad {
    constructor(material) {
        this._mesh = new THREE.Mesh(_geometry, material);
    }

    dispose() {
        this._mesh.geometry.dispose();
    }

    render(renderer) {
        renderer.render(this._mesh, _camera);
    }

    get material() {
        return this._mesh.material;
    }

    set material(value) {
        this._mesh.material = value;
    }
}
