import * as THREE from 'three';

const vertexShader = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const fragmentShader = `
varying vec2 vUv;
uniform float uHealth; // 0.0 to 1.0
uniform float uMaxHp;
uniform vec3 uColor;
uniform vec3 uBgColor;
uniform vec3 uBorderColor;

void main() {
    // Border thickness (in UV space, approx)
    float border = 0.05; 
    
    // Check border
    if (vUv.x < border || vUv.x > 1.0 - border || vUv.y < border || vUv.y > 1.0 - border) {
        gl_FragColor = vec4(uBorderColor, 1.0);
        return;
    }

    // Inner bar UV
    vec2 innerUv = (vUv - border) / (1.0 - 2.0 * border);
    
    if (innerUv.x > uHealth) {
        gl_FragColor = vec4(uBgColor, 1.0); // Empty part
    } else {
        gl_FragColor = vec4(uColor, 1.0); // Filled part
        
        // Segments
        // 1 segment per 100 HP
        // Total width represents uMaxHp
        // Pixel position x corresponds to hp value: x * uMaxHp
        
        float hpPos = innerUv.x * uMaxHp;
        
        // Check for 1000 HP lines (Thick)
        // We want a line if hpPos is close to a multiple of 1000
        // Use modulus
        
        float seg1000 = mod(hpPos, 1000.0);
        float seg100 = mod(hpPos, 100.0);
        
        // Line width in HP units. If bar is 2000 HP, 1% is 20 HP.
        // We want constant pixel width lines, but in shader we work in UV or HP units.
        // Let's approximate.
        
        float lineWidth = uMaxHp * 0.005; // Dynamic width based on total HP to keep it visible?
        // Actually, for very high HP, lines get squeezed.
        // Let's try fixed threshold in UV space? No, must be in HP space.
        
        if (seg1000 < lineWidth * 2.0 && hpPos > 10.0) { // Thick line
            gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        } else if (seg100 < lineWidth && hpPos > 10.0) { // Thin line
            gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5); // Semi-transparent black
        }
    }
}
`;

export class HealthBar {
    constructor(parent, {
        width = 3,
        height = 0.3,
        yOffset = 2,
        team = 'blue', // 'blue' (ally) or 'red' (enemy)
        maxHp = 1000,
        show = true,
    } = {}) {
        this.width = width;
        this.height = height;
        this.visible = show;

        this.group = new THREE.Group();
        this.group.position.set(0, yOffset, 0);
        this.group.visible = this.visible;
        parent.add(this.group);

        // Colors
        // LoL: Ally = Green/Blue, Enemy = Red
        // We'll use Green for Blue team (Ally perspective usually) and Red for Red team.
        // If we implement local player team check later, we can swap.
        const color = team === 'blue' ? new THREE.Color(0x00ff00) : new THREE.Color(0xff0000);
        const bgColor = new THREE.Color(0x111111);
        const borderColor = new THREE.Color(0x000000);

        const geometry = new THREE.PlaneGeometry(width, height);

        this.uniforms = {
            uHealth: { value: 1.0 },
            uMaxHp: { value: maxHp },
            uColor: { value: color },
            uBgColor: { value: bgColor },
            uBorderColor: { value: borderColor }
        };

        const material = new THREE.ShaderMaterial({
            vertexShader,
            fragmentShader,
            uniforms: this.uniforms,
            transparent: true,
            side: THREE.DoubleSide
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.group.add(this.mesh);
    }

    setVisible(v) {
        this.visible = !!v;
        this.group.visible = this.visible;
    }

    updateHealth(current, max) {
        this.uniforms.uHealth.value = current / max;
        this.uniforms.uMaxHp.value = max;
    }

    // Legacy support if needed, but prefer updateHealth
    setPercent(p) {
        this.uniforms.uHealth.value = p;
    }

    update(camera) {
        if (!this.group.visible) return;
        this.group.lookAt(camera.position);
    }
}
