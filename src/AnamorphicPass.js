import {
    ShaderMaterial,
    UniformsUtils,
    Vector2,
    Color
} from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const AnamorphicShader = {

    name: 'AnamorphicShader',

    uniforms: {

        'tDiffuse': { value: null },
        'strength': { value: 1.0 },
        'threshold': { value: 0.8 },
        'resolution': { value: new Vector2(1024, 1024) },
        'color': { value: new Color(0x00aaff) } // Cyan-ish tint for sci-fi look

    },

    vertexShader: /* glsl */`

		varying vec2 vUv;

		void main() {

			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

		}`,

    fragmentShader: /* glsl */`

		uniform sampler2D tDiffuse;
		uniform float strength;
		uniform float threshold;
		uniform vec2 resolution;
		uniform vec3 color;

		varying vec2 vUv;

        float luma_val( vec3 rgb ) {
            return dot( rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
        }

		void main() {

			vec4 texel = texture2D( tDiffuse, vUv );
			vec3 original = texel.rgb;
			
			vec3 flare = vec3(0.0);
            float samples = 48.0; // Slightly reduced for stability/perf
			float density = 1.5; // How wide the flare spreads relative to screen
			
			// Horizontal blur loop
			for(float i = -samples; i < samples; i++) {
				if (i == 0.0) continue;
				
				// Horizontal offset only
				vec2 offset = vec2(i * density / resolution.x, 0.0);
				vec2 uv = vUv + offset;
				
				// Clamp UV to avoid wrapping artifacts
				if(uv.x < 0.0 || uv.x > 1.0) continue;
				
				vec4 sampleCol = texture2D( tDiffuse, uv );
                float lum = luma_val(sampleCol.rgb);
				
				if(lum > threshold) {
					// Weight falls off with distance
					float weight = (1.0 - abs(i) / samples);
					weight = pow(weight, 4.0); // Exponential falloff for "core" brightness
					
					// Accumulate
					flare += sampleCol.rgb * weight;
				}
			}

			// Add flare to original. 
			// Multiply by color to tint the flare.
			// Divide by samples to normalize intensity somewhat, but we want it punchy.
			vec3 finalColor = original + (flare * strength * color / 10.0);

			gl_FragColor = vec4( finalColor, texel.a );

		}`

};

export class AnamorphicPass extends Pass {

    constructor(strength = 1.0, threshold = 1.2) {

        super();

        this.strength = strength;
        this.threshold = threshold;

        this.uniforms = UniformsUtils.clone(AnamorphicShader.uniforms);

        this.material = new ShaderMaterial({

            defines: Object.assign({}, AnamorphicShader.defines),
            uniforms: this.uniforms,
            vertexShader: AnamorphicShader.vertexShader,
            fragmentShader: AnamorphicShader.fragmentShader

        });

        this.fsQuad = new FullScreenQuad(this.material);

    }

    render(renderer, writeBuffer, readBuffer /*, deltaTime, maskActive */) {

        if (this.uniforms['tDiffuse']) {

            this.uniforms['tDiffuse'].value = readBuffer.texture;

        }

        this.uniforms['resolution'].value.set(readBuffer.width, readBuffer.height);
        this.uniforms['strength'].value = this.strength;
        this.uniforms['threshold'].value = this.threshold;

        if (this.renderToScreen) {

            renderer.setRenderTarget(null);
            this.fsQuad.render(renderer);

        } else {

            renderer.setRenderTarget(writeBuffer);
            if (this.clear) renderer.clear();
            this.fsQuad.render(renderer);

        }

    }

    setSize(width, height) {
        this.uniforms['resolution'].value.set(width, height);
    }

}
