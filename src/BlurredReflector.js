import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// A thin wrapper around examples' Reflector that applies a simple built-in blur
// to the reflection texture in the fragment shader. Keeps it self-contained
// (no EffectComposer), and runs at the reflector's internal texture resolution.
export class BlurredReflector extends Reflector {
    constructor(geometry, {
        color = 0x222222,
        textureWidth = 512,
        textureHeight = 512,
        clipBias = 0.0,
        multisample = 2,
        blurPixels = 2.0,      // blur radius in pixels at the reflector texture scale
        mixStrength = 1.0      // 0..1, how much to replace with blurred version
    } = {}) {
        // Provide a custom shader to Reflector so we can add blur uniforms
        const shader = BlurredReflectorShader;
        super(geometry, { color, textureWidth, textureHeight, clipBias, multisample, shader });

        // Extra uniforms
        this.material.uniforms.texelSize = { value: new THREE.Vector2(1 / textureWidth, 1 / textureHeight) };
        this.material.uniforms.blur = { value: blurPixels };
        this.material.uniforms.mixStrength = { value: mixStrength };

        // If texture size changes externally, allow updating texelSize
        this.updateTexelSize = () => {
            const rt = this.getRenderTarget?.();
            if (rt) this.material.uniforms.texelSize.value.set(1 / rt.width, 1 / rt.height);
        };
    }
}

const BlurredReflectorShader = {
    name: 'BlurredReflectorShader',
    uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        texelSize: { value: new THREE.Vector2(1 / 512, 1 / 512) },
        blur: { value: 2.0 },
        mixStrength: { value: 1.0 }
    },
    vertexShader: /* glsl */`
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main(){
            vUv = textureMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
        }
    `,
    fragmentShader: /* glsl */`
        uniform vec3 color;
        uniform sampler2D tDiffuse;
        uniform vec2 texelSize;
        uniform float blur;        // pixels at texture scale
        uniform float mixStrength; // 0..1
        varying vec4 vUv;
        #include <logdepthbuf_pars_fragment>

        float blendOverlayF(float base, float blend){
            return (base < 0.5) ? (2.0 * base * blend) : (1.0 - 2.0 * (1.0 - base) * (1.0 - blend));
        }
        vec3 blendOverlay(vec3 base, vec3 blend){
            return vec3(
                blendOverlayF(base.r, blend.r),
                blendOverlayF(base.g, blend.g),
                blendOverlayF(base.b, blend.b)
            );
        }

        vec3 sampleProj(vec2 uv){
            vec4 p = vec4(uv, vUv.zw);
            return texture2DProj(tDiffuse, p).rgb;
        }

        void main(){
            #include <logdepthbuf_fragment>
            // Convert projected UV to normalized uv
            vec2 uv = vUv.xy / vUv.w;
            // Base sample
            vec3 base = texture2D(tDiffuse, uv).rgb;
            // Simple 9-tap blur kernel using texelSize*blur
            vec2 o = texelSize * blur;
            vec3 acc = base * 0.2;
            acc += texture2D(tDiffuse, uv + vec2( o.x, 0.0)).rgb * 0.12;
            acc += texture2D(tDiffuse, uv + vec2(-o.x, 0.0)).rgb * 0.12;
            acc += texture2D(tDiffuse, uv + vec2( 0.0, o.y)).rgb * 0.12;
            acc += texture2D(tDiffuse, uv + vec2( 0.0,-o.y)).rgb * 0.12;
            acc += texture2D(tDiffuse, uv + vec2( o.x, o.y)).rgb * 0.08;
            acc += texture2D(tDiffuse, uv + vec2(-o.x, o.y)).rgb * 0.08;
            acc += texture2D(tDiffuse, uv + vec2( o.x,-o.y)).rgb * 0.08;
            acc += texture2D(tDiffuse, uv + vec2(-o.x,-o.y)).rgb * 0.08;
            // Blend towards blurred result
            vec3 blurred = mix(base, acc, clamp(mixStrength, 0.0, 1.0));
            // Overlay with tint color like default Reflector
            vec3 overlayed = blendOverlay(blurred, color);
            gl_FragColor = vec4(overlayed, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
        }
    `
};

