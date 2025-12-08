import * as THREE from 'three';
import { BlurredReflector } from './BlurredReflector.js';

// A lightweight ground effect for abilities: animated soft rings + glow on the floor
// Designed to be cheap (no post dependencies), additive blended, and bloom-friendly.
export class FloorAbility {
    constructor(scene, position, {
        color = 0x74ccf4,
        radius = 6.0,
        duration = 1.6,
        ringCount = 2,
        ringWidth = 0.12,
        pulseSpeed = 1.6,
        startTime = performance.now() * 0.001,
        reflection = false,
        reflectionTexture = 256,
        reflectionBlur = 2.0,
        reflectionMix = 1.0
    } = {}) {
        this.scene = scene;
        this.position = position.clone();
        this.color = new THREE.Color(color);
        this.radius = radius;
        this.duration = duration;
        this.ringCount = ringCount;
        this.ringWidth = ringWidth;
        this.pulseSpeed = pulseSpeed;
        this.startTime = startTime;
        this.active = true;

        const geo = new THREE.PlaneGeometry(2.0, 2.0, 1, 1); // unit plane; we'll scale

        const vertex = `
            varying vec2 vUv;
            void main(){
                vUv = uv * 2.0 - 1.0; // -1..1
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_Position = projectionMatrix * mv;
            }
        `;
        const fragment = `
            precision mediump float;
            varying vec2 vUv; // -1..1
            uniform float uTime;
            uniform vec3 uColor;
            uniform float uRadius;
            uniform float uDuration;
            uniform float uRingWidth;
            uniform float uSpeed;
            uniform float uRings;
            // helper
            float ring(vec2 p, float r, float w){
                float d = length(p);
                return smoothstep(r, r - w, d) * smoothstep(r + w, r, d);
            }
            void main(){
                vec2 p = vUv;
                // radial falloff for softness
                float dist = length(p);
                float soft = smoothstep(1.0, 0.2, dist);
                float t = uTime * uSpeed;
                vec3 col = vec3(0.0);
                float rings = uRings;
                for (float i = 0.0; i < 6.0; i += 1.0){
                    if(i >= rings) break;
                    float phase = fract(t + i * 0.33);
                    float r = mix(0.05, 1.0, phase);
                    float w = uRingWidth * (0.6 + 0.8 * (1.0 - phase));
                    float k = ring(p, r, w);
                    col += k;
                }
                // center glow
                float center = smoothstep(0.15, 0.0, dist);
                col += center * 0.6;
                col *= soft;
                // lifetime fade
                float life = clamp(1.0 - uTime / max(0.0001, uDuration), 0.0, 1.0);
                vec3 c = uColor * col * (0.8 + 0.4 * life);
                float alpha = col * life;
                gl_FragColor = vec4(c, alpha);
            }
        `;

        this.uniforms = {
            uTime: { value: 0 },
            uColor: { value: this.color },
            uRadius: { value: radius },
            uDuration: { value: duration },
            uRingWidth: { value: this.ringWidth },
            uSpeed: { value: pulseSpeed },
            uRings: { value: ringCount }
        };

        const mat = new THREE.ShaderMaterial({
            vertexShader: vertex,
            fragmentShader: fragment,
            uniforms: this.uniforms,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide
        });

        this.mesh = new THREE.Mesh(geo, mat);
        this.mesh.rotation.x = -Math.PI * 0.5;
        this.mesh.position.copy(this.position);
        this.mesh.scale.setScalar(this.radius);
        this.mesh.layers.enable(1); // bloom
        this.mesh.renderOrder = 2;
        this.scene.add(this.mesh);

        // Optional local blurred reflection under the pulse
        if (reflection) {
            const size = Math.max(64, Math.floor(reflectionTexture));
            const geom = new THREE.PlaneGeometry(this.radius * 2.2, this.radius * 2.2);
            this.reflector = new BlurredReflector(geom, {
                color: 0x111111,
                textureWidth: size,
                textureHeight: size,
                blurPixels: reflectionBlur,
                mixStrength: reflectionMix,
                multisample: 0
            });
            this.reflector.rotation.x = -Math.PI * 0.5;
            this.reflector.position.copy(this.position);
            this.reflector.position.y = Math.max(0, this.position.y) - 0.001;
            this.reflector.renderOrder = 0;
            this.scene.add(this.reflector);
        }
    }

    update(nowSeconds){
        if (!this.active) return;
        const t = nowSeconds - this.startTime;
        this.uniforms.uTime.value = t;
        if (t >= this.duration){
            this.dispose();
        }
    }

    dispose(){
        if (!this.active) return;
        this.active = false;
        try { this.scene.remove(this.mesh); } catch {}
        try { this.mesh.geometry.dispose(); } catch {}
        try { this.mesh.material.dispose(); } catch {}
        if (this.reflector) {
            try { this.scene.remove(this.reflector); } catch {}
            try { this.reflector.dispose(); } catch {}
            this.reflector = null;
        }
    }
}
