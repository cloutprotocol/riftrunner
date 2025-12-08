import { GUI } from './GUI.js';
import { DebugControls } from './DebugControls.js';
import { Minimap } from './Minimap.js';
import { AbilitiesUI } from './AbilitiesUI.js';
import { Shop } from './Shop.js';
import { Champion } from './Champion.js';
import { GameMap } from './GameMap.js';
import { Camera } from './Camera.js';
import { Input } from './Input.js';
import { VFXManager } from './VFXManager.js';
import { WaveManager } from './WaveManager.js';
import { MapTheme } from './MapTheme.js';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { RectAreaLightHelper } from 'three/addons/helpers/RectAreaLightHelper.js';
import { GodRaysPass } from './GodRaysPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GlitchPass } from 'three/addons/postprocessing/GlitchPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { FilmPass } from 'three/addons/postprocessing/FilmPass.js';
import { SepiaShader } from 'three/addons/shaders/SepiaShader.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { AnamorphicPass } from './AnamorphicPass.js';

export class Game {
    constructor(options = {}) {
        this.container = document.getElementById('game-container');

        // Scene Setup
        // Scene Setup
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x000511); // Void Black

        // Fog tuned to latest settings
        const isMobile = window.innerWidth < 768;
        // Reduce fog on mobile to prevent "haze" wash-out if post-proc isn't handling it well
        this.scene.fog = new THREE.FogExp2(0x054f61, isMobile ? 0.0001 : 0.0003);

        // Initialize RectAreaLight
        RectAreaLightUniformsLib.init();

        // Renderer Setup
        if (options.renderer) {
            this.renderer = options.renderer;
            // Ensure tone mapping is set if reusing renderer
            this.renderer.outputColorSpace = THREE.SRGBColorSpace;
            this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.4;
        } else {
            this.renderer = new THREE.WebGLRenderer({
                antialias: true,
                powerPreference: "high-performance"
            });
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFShadowMap;
            this.renderer.outputColorSpace = THREE.SRGBColorSpace;
            this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.4;
            this.container.appendChild(this.renderer.domElement);
        }

        // Performance config (global hook for other modules)
        // Defaults favor visuals; toggled by Performance Mode.
        window.RIFT_PERF = window.RIFT_PERF || {
            enabled: false,
            dpr: 1.1,
            shadowMapSize: 1024,
            shadowType: 'PCF', // 'PCF' | 'PCFSoft'
            shadowUpdateInterval: 2, // update shadow map every N frames (2 => ~30 fps)
            shadowFrustumHalf: 190, // half-extent for dir light frustum
            shadowNear: 20,
            shadowFar: 400,
            // DOF (cheap & subtle)
            enableDOF: false,
            dofFocus: 118,
            dofAperture: 0.00001,
            dofMaxBlur: 0.0065,
            // SSAO
            enableSSAO: false,
            ssaoRadius: 4,
            ssaoMinDistance: 0.014,
            ssaoMaxDistance: 0.36,
            // Optional: disable anamorphic flares in gameplay for stability
            disableAnamorphic: false,
            disableProjectileLights: true,
            disableTrafficSpotlights: true,
            disableTrafficPointLights: true,
            disableTowerPointLights: true,
            streetLightsMode: 'emissive', // 'emissive' | 'lights'
            // Post defaults
            disablePost: false,
            exposure: 1.4,
            bloomStrength: 0.25,
            bloomRadius: 0.35,
            bloomMixStrength: 0.8,
            bloomThreshold: 0.415,
            trailModulo: 2,
            maxParticles: 1000,
            // VFX throttles
            minionVfxLite: true,
            minionDamageNumbers: false,
            // Champion passive cleave on minion hits
            cleaveEnabled: true,
            cleaveRadius: 3.5,
            cleavePct: 0.35
        };

        this.onGameOver = options.onGameOver; // Callback for external handling
        this.isDemo = options.isDemo || false;

        // Attack cursor overlay (follows mouse on attackable hover)
        this.attackCursorEl = document.createElement('div');
        this.attackCursorEl.style.position = 'fixed';
        this.attackCursorEl.style.left = '0';
        this.attackCursorEl.style.top = '0';
        this.attackCursorEl.style.width = '18px';
        this.attackCursorEl.style.height = '18px';
        this.attackCursorEl.style.border = '2px solid #ff3333';
        this.attackCursorEl.style.borderRadius = '50%';
        this.attackCursorEl.style.transform = 'translate(-50%, -50%)';
        this.attackCursorEl.style.pointerEvents = 'none';
        this.attackCursorEl.style.zIndex = '1001';
        this.attackCursorEl.style.display = 'none';
        const h = document.createElement('div');
        h.style.position = 'absolute';
        h.style.left = '2px';
        h.style.right = '2px';
        h.style.top = '50%';
        h.style.height = '2px';
        h.style.background = '#ff3333';
        h.style.transform = 'translateY(-50%)';
        const v = document.createElement('div');
        v.style.position = 'absolute';
        v.style.top = '2px';
        v.style.bottom = '2px';
        v.style.left = '50%';
        v.style.width = '2px';
        v.style.background = '#ff3333';
        v.style.transform = 'translateX(-50%)';
        this.attackCursorEl.appendChild(h);
        this.attackCursorEl.appendChild(v);
        document.body.appendChild(this.attackCursorEl);

        // Starfield
        this.createStarfield();

        // Lighting - Using MapTheme

        // 1. Hemisphere
        const hemiLight = new THREE.HemisphereLight(
            MapTheme.lighting.hemiSky,
            MapTheme.lighting.hemiGround,
            MapTheme.lighting.hemiIntensity
        );
        hemiLight.position.set(0, 200, 0);
        this.scene.add(hemiLight);
        this._hemiLightRef = hemiLight;

        // 2. Main Sun (Directional)
        const dirLight = new THREE.DirectionalLight(
            MapTheme.lighting.sunColor,
            MapTheme.lighting.sunIntensity
        );
        dirLight.position.set(100, 300, 100); // Raised high
        dirLight.castShadow = true;

        // Shadow map resolution (perf-aware)
        dirLight.shadow.mapSize.width = window.RIFT_PERF.shadowMapSize || 1024;
        dirLight.shadow.mapSize.height = window.RIFT_PERF.shadowMapSize || 1024;

        // Tighter shadow frustum for sharpness
        dirLight.shadow.camera.near = window.RIFT_PERF.shadowNear || 20;
        dirLight.shadow.camera.far = window.RIFT_PERF.shadowFar || 400;
        const hf = window.RIFT_PERF.shadowFrustumHalf || 190;
        dirLight.shadow.camera.left = -hf;
        dirLight.shadow.camera.right = hf;
        dirLight.shadow.camera.top = hf;
        dirLight.shadow.camera.bottom = -hf;

        // Bias to fix aliasing artifacts (acne/peter-panning)
        dirLight.shadow.bias = -0.0005;
        if (dirLight.shadow.normalBias !== undefined) dirLight.shadow.normalBias = 0.02;

        this.scene.add(dirLight);
        this._dirLightRef = dirLight;

        // Lens Flare
        const textureLoader = new THREE.TextureLoader();
        // Generate a simple flare texture
        const flareTexture = this.createFlareTexture();
        const lensflare = new Lensflare();
        lensflare.addElement(new LensflareElement(flareTexture, 200, 0, new THREE.Color(0xffffff)));
        lensflare.addElement(new LensflareElement(flareTexture, 60, 0.6));
        lensflare.addElement(new LensflareElement(flareTexture, 70, 0.7));
        lensflare.addElement(new LensflareElement(flareTexture, 120, 0.9));
        lensflare.addElement(new LensflareElement(flareTexture, 70, 1.0));
        dirLight.add(lensflare);
        this._lensflareRef = lensflare;



        // 3. Ambient (Fill)
        const ambientLight = new THREE.AmbientLight(
            MapTheme.lighting.ambientColor,
            MapTheme.lighting.ambientIntensity
        );
        this.scene.add(ambientLight);
        this._ambientLightRef = ambientLight;

        // Hover/select infrastructure (must initialize before Map/Champion)
        this.hoverObjects = [];
        this.hoverUnits = new Map(); // uuid -> unit
        this.hoveredUnit = null;
        this._hoverHighlightedUnit = null;

        // Register hoverable helper
        this.registerHoverable = (unit, mesh) => {
            this.hoverObjects.push(mesh);
            this.hoverUnits.set(mesh.uuid, unit);
        };

        // Minions & Waves
        this.minions = [];

        // VFX (pass renderer now; set camera after it's created)
        this.vfx = new VFXManager(this.scene, this.renderer);

        // Components
        this.map = new GameMap(this.scene, this); // Pass this (game)
        this.champion = new Champion(this.scene, this);
        this.camera = new Camera(this.champion.mesh);
        // Provide camera to VFX for screen projection
        this.vfx.setCamera(this.camera.instance);
        this.input = new Input(this.scene, this.camera.instance, this.champion, this.map, this);

        // Post-Processing Setup
        this.BLOOM_SCENE = 1;
        this.bloomLayer = new THREE.Layers();
        this.bloomLayer.set(this.BLOOM_SCENE);
        this.darkMaterial = new THREE.MeshBasicMaterial({ color: 'black' });
        this.materials = {};
        if (!window.RIFT_PERF.disablePost) {
            const renderScene = new RenderPass(this.scene, this.camera.instance);

            // 1. Bloom Composer (Renders glowing objects only)
            const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), window.RIFT_PERF.bloomStrength, 0.4, 0.85);
            bloomPass.threshold = window.RIFT_PERF.bloomThreshold ?? 0;
            bloomPass.strength = window.RIFT_PERF.bloomStrength;
            bloomPass.radius = window.RIFT_PERF.bloomRadius;

            this.bloomComposer = new EffectComposer(this.renderer);
            this.bloomComposer.renderToScreen = false;
            this.bloomComposer.addPass(renderScene);
            this.bloomComposer.addPass(bloomPass);
            this._bloomPass = bloomPass;

            // 2. Final Composer (Mixes Scene + GodRays + Bloom)
            // Use HalfFloatType for HDR support (essential for Anamorphic flares on bright sources)
            const renderTarget = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
                type: THREE.HalfFloatType,
                minFilter: THREE.LinearFilter,
                magFilter: THREE.LinearFilter,
                stencilBuffer: false,
                depthBuffer: true
            });
            this.finalComposer = new EffectComposer(this.renderer, renderTarget);
            this.finalComposer.addPass(renderScene);

            // Optional SSAO (screen-space AO) for WebGL; cheaper than SSGI
            this._ssaoPass = new SSAOPass(this.scene, this.camera.instance, window.innerWidth, window.innerHeight);
            this._ssaoPass.kernelRadius = window.RIFT_PERF.ssaoRadius ?? 8;
            this._ssaoPass.minDistance = window.RIFT_PERF.ssaoMinDistance ?? 0.005;
            this._ssaoPass.maxDistance = window.RIFT_PERF.ssaoMaxDistance ?? 0.1;
            this._ssaoPass.enabled = !!window.RIFT_PERF.enableSSAO;
            this.finalComposer.addPass(this._ssaoPass);

            // God Rays
            const sunPos = new THREE.Vector3(100, 300, 100);
            const sunGeo = new THREE.SphereGeometry(60, 64, 64);
            const sunMat = new THREE.MeshStandardMaterial({ color: 0xaaccff, emissive: 0x5588ff, emissiveIntensity: 1.0, roughness: 0.5 });
            const sunMesh = new THREE.Mesh(sunGeo, sunMat);
            sunMesh.position.copy(sunPos);
            sunMesh.layers.enable(1);
            this.scene.add(sunMesh);
            this._sunMeshRef = sunMesh;

            const godRaysPass = new GodRaysPass(this.scene, this.camera.instance, sunPos, { bgColor: 0x000511, sunColor: 0xaaccff, intensity: 0.2 });
            this.finalComposer.addPass(godRaysPass);
            this._godRaysPass = godRaysPass;

            // Mix Pass (Combines Final Scene with Bloom Texture)
            const mixPass = new ShaderPass(
                new THREE.ShaderMaterial({
                    uniforms: {
                        baseTexture: { value: null },
                        bloomTexture: { value: this.bloomComposer.renderTarget2.texture },
                        bloomStrength: { value: window.RIFT_PERF.bloomMixStrength },
                        exposure: { value: window.RIFT_PERF.exposure ?? 1.4 }
                    },
                    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
                    fragmentShader: `uniform sampler2D baseTexture; uniform sampler2D bloomTexture; uniform float bloomStrength; uniform float exposure; varying vec2 vUv; void main(){ vec4 base = texture2D(baseTexture, vUv); vec4 bloom = texture2D(bloomTexture, vUv); gl_FragColor = vec4(base.rgb * exposure + bloom.rgb * bloomStrength, base.a); }`,
                    defines: {}
                }), 'baseTexture'
            );
            mixPass.needsSwap = true;
            this.finalComposer.addPass(mixPass);
            this._mixPass = mixPass;

            // Anamorphic Flares (Sci-fi horizontal streaks)
            const anamorphicPass = new AnamorphicPass(1.0, 1.2); // Strength, Threshold
            this.finalComposer.addPass(anamorphicPass);
            this._anamorphicPass = anamorphicPass;

            const outputPass = new OutputPass();
            this.finalComposer.addPass(outputPass);

            // Store composer reference for resize (we'll resize both)
            this.composer = this.finalComposer; // kept for compatibility
        } else {
            this.bloomComposer = null;
            this.finalComposer = null;
            this._bloomPass = null;
            this._godRaysPass = null;
            this._godRaysPass = null;
            this._mixPass = null;
            this._anamorphicPass = null;
            this._sunMeshRef = null;
        }

        this.waveManager = new WaveManager(this);

        // GUI
        this.gui = new GUI(this);
        this.minimap = new Minimap(this);
        this.abilitiesUI = new AbilitiesUI(this);
        this.shop = new Shop(this);
        this.gui.addComponent(this.minimap);
        this.gui.addComponent(this.abilitiesUI);
        this.gui.addComponent(this.shop);

        this.projectiles = [];

        // Clock
        this.clock = new THREE.Clock();
        this.gameTime = 0; // seconds

        // FPS / Perf Counter
        this.fpsDiv = document.createElement('div');
        this.fpsDiv.style.position = 'absolute';
        this.fpsDiv.style.top = '10px';
        this.fpsDiv.style.left = '10px';
        this.fpsDiv.style.color = 'white';
        this.fpsDiv.style.backgroundColor = 'rgba(0,0,0,0.5)';
        this.fpsDiv.style.padding = '5px';
        this.fpsDiv.style.fontFamily = 'monospace';
        this.fpsDiv.style.pointerEvents = 'none'; // Important so clicks pass through
        if (window.innerWidth < 768) {
            this.fpsDiv.style.display = 'none';
        }
        this.container.appendChild(this.fpsDiv);
        this.frameCount = 0;
        this.lastTime = 0;
        this._lastPerfSample = 0;
        this.performanceMode = !!window.RIFT_PERF.enabled;

        // Keyboard toggle for Performance Mode
        this._onKeydown = (e) => {
            if (e.code === 'KeyP') this.togglePerformanceMode();
            if (e.code === 'KeyF') {
                // Debug: drop a floor pulse at champion position
                try {
                    const pos = this.champion?.mesh?.position?.clone() || new THREE.Vector3();
                    pos.y = 0.05;
                    this.vfx.createFloorPulse(pos, { color: 0x7f00c5, radius: 6.0, duration: 1.8, ringCount: 3, ringWidth: 0.12, pulseSpeed: 1.5, reflection: !!e.shiftKey, reflectionTexture: 256, reflectionBlur: 2.0, reflectionMix: 1.0 });
                } catch { }
            }
        };
        window.addEventListener('keydown', this._onKeydown);

        // Shadow update throttling (reduce shadow render passes)
        this.renderer.shadowMap.autoUpdate = false;
        this._shadowUpdateInterval = window.RIFT_PERF.shadowUpdateInterval || 2;
        // Shadow update throttling (reduce shadow render passes)
        this.renderer.shadowMap.autoUpdate = false;
        this._shadowUpdateInterval = window.RIFT_PERF.shadowUpdateInterval || 2;
        this._shadowFrame = 0;

        // Projectile Light Pool (Simulate "Tiled Lighting" effect efficiently)
        this.lightPool = [];
        const poolSize = 12; // Max lights for projectiles
        for (let i = 0; i < poolSize; i++) {
            const pl = new THREE.PointLight(0xffffff, 2, 8);
            pl.visible = false;
            pl.castShadow = false; // Too expensive
            this.scene.add(pl);
            this.lightPool.push(pl);
        }

        // Resize Handler
        this._onResize = () => this.onWindowResize();
        window.addEventListener('resize', this._onResize);

        // Ensure initial settings applied without overriding defaults
        this.applyPerfSettings();

        // Debug controls (lil-gui). Press 'G' to toggle visibility.
        // Disable on mobile to save screen space
        if (window.innerWidth >= 768) {
            this.debug = new DebugControls(this);
        }
    }

    // External API to update billboard score on the sign
    setScore(blue, red) {
        if (this.map && typeof this.map.setBillboardScore === 'function') {
            this.map.setBillboardScore(blue | 0, red | 0);
        }
    }

    async prewarm() {
        try {
            // Compile programs for current scene/camera to avoid first-frame jank
            this.renderer.compile(this.scene, this.camera.instance);
        } catch { }
        // Tiny async wait allows browser to batch compile
        await new Promise(r => setTimeout(r, 50));
        try {
            // Render one very quick frame (no post) to warm caches
            const prev = window.RIFT_PERF.disablePost;
            window.RIFT_PERF.disablePost = true;
            this.applyPerfSettings();
            this.renderer.render(this.scene, this.camera.instance);
            window.RIFT_PERF.disablePost = prev;
            this.applyPerfSettings();
        } catch { }
    }

    addProjectile(projectile) {
        this.projectiles.push(projectile);
        // Inject game reference to projectile for VFX access
        projectile.game = this;
    }

    registerHoverable(unit, object3D) {
        this.hoverObjects.push(object3D);
        this.hoverUnits.set(object3D.uuid, unit);
    }

    // Draw minion aggro from team 'defenderTeam' onto attackerChampion for a short duration
    drawMinionAggroOnChampion(attackerChampion, defenderTeam, duration = 2.5, radius = 20) {
        if (!attackerChampion || !defenderTeam) return;
        for (const m of this.minions) {
            if (!m.active || m.stats.dead) continue;
            if (m.team !== defenderTeam) continue;
            const dist = m.group.position.distanceTo(attackerChampion.mesh.position);
            if (dist <= radius && m.setAggro) {
                m.setAggro(attackerChampion, duration);
            }
        }
    }

    setHoveredUnit(unit) {
        this.hoveredUnit = unit || null;
        // Notify champion for hover indicators (range ring, markers)
        if (this.champion && typeof this.champion.onHoverChange === 'function') {
            this.champion.onHoverChange(this.hoveredUnit);
        }
        // Highlight attackable enemies and change cursor
        const canAttack = unit && unit.team && unit.team !== this.champion.team && !unit.stats?.dead;
        // Remove previous highlight
        if (this._hoverHighlightedUnit && this._hoverHighlightedUnit !== unit) {
            this.applyHighlight(this._hoverHighlightedUnit, false);
            this._hoverHighlightedUnit = null;
        }
        if (canAttack) {
            this.applyHighlight(unit, true);
            this._hoverHighlightedUnit = unit;
            try { if (!this.champion.attackTarget) document.body.style.cursor = 'crosshair'; } catch { }
        } else {
            if (!this.champion.attackTarget) { try { document.body.style.cursor = 'default'; } catch { } }
        }
        // Champion health bar always on
        if (this.champion && this.champion.healthBar) {
            this.champion.healthBar.setVisible(true);
        }
        // Minions
        for (const m of this.minions) {
            if (m.healthBar) m.healthBar.setVisible(unit === m);
        }
        // Towers
        if (this.map && this.map.towers) {
            for (const t of this.map.towers) {
                if (t.healthBar) t.healthBar.setVisible(unit === t);
            }
        }
        // Nexuses
        if (this.map && this.map.nexuses) {
            for (const n of this.map.nexuses) {
                if (n.healthBar) n.healthBar.setVisible(unit === n);
            }
        }
    }

    showAttackCursor(screenX, screenY, active = false) {
        if (!this.attackCursorEl) return;
        this.attackCursorEl.style.display = 'block';
        this.attackCursorEl.style.left = `${screenX}px`;
        this.attackCursorEl.style.top = `${screenY}px`;
        const color = active ? '#ff3333' : '#ffaa33';
        this.attackCursorEl.style.borderColor = color;
        const children = this.attackCursorEl.children;
        for (let i = 0; i < children.length; i++) children[i].style.background = color;
    }

    hideAttackCursor() {
        if (this.attackCursorEl) this.attackCursorEl.style.display = 'none';
    }

    applyHighlight(unit, on) {
        const root = unit.group || unit.mesh;
        if (!root) return;
        root.traverse((obj) => {
            if (!obj.isMesh || !obj.material) return;
            const mat = obj.material;
            if (!mat.emissive) return;
            if (on) {
                if (!obj.userData.__prevEmissive) {
                    obj.userData.__prevEmissive = mat.emissive.clone();
                    obj.userData.__prevEmissiveIntensity = mat.emissiveIntensity ?? 0;
                }
                mat.emissive.setHex(0xffff66);
                if (typeof mat.emissiveIntensity === 'number') mat.emissiveIntensity = Math.max(0.6, mat.emissiveIntensity);
                mat.needsUpdate = true;
            } else if (obj.userData.__prevEmissive) {
                mat.emissive.copy(obj.userData.__prevEmissive);
                if (typeof mat.emissiveIntensity === 'number' && obj.userData.__prevEmissiveIntensity !== undefined) {
                    mat.emissiveIntensity = obj.userData.__prevEmissiveIntensity;
                }
                delete obj.userData.__prevEmissive;
                delete obj.userData.__prevEmissiveIntensity;
                mat.needsUpdate = true;
            }
        });
    }

    start() {
        this.renderer.setAnimationLoop(() => this.update());
    }

    update() {
        const delta = Math.min(0.05, Math.max(0.001, this.clock.getDelta()));
        this.updateLogic(delta);
        this.render();
    }

    updateLogic(delta) {
        this.gameTime += delta;
        const now = performance.now();

        // FPS / Perf Counter Logic (update once per second)
        this.frameCount++;
        if (now - this.lastTime >= 1000) {
            const r = this.renderer.info;
            // Light counts (sample once per second)
            let dir = 0, hemi = 0, point = 0, spot = 0, rect = 0, casters = 0;
            this.scene.traverse((obj) => {
                if (obj.isLight) {
                    if (obj.isDirectionalLight) dir++;
                    else if (obj.isHemisphereLight) hemi++;
                    else if (obj.isPointLight) point++;
                    else if (obj.isSpotLight) spot++;
                    else if (obj.type === 'RectAreaLight') rect++;
                }
                if (obj.castShadow) casters++;
            });
            const stats = `FPS: ${this.frameCount}\n` +
                `drawCalls: ${r.render.calls}  tris: ${r.render.triangles}\n` +
                `lights d:${dir} h:${hemi} p:${point} s:${spot} ra:${rect}  casters:${casters}\n` +
                `perf:${this.performanceMode ? 'on' : 'off'} post:${window.RIFT_PERF.disablePost ? 'off' : 'on'}`;
            this.fpsDiv.innerText = stats;
            this.frameCount = 0;
            this.lastTime = now;
            // Enforce budgets once per second
            this.enforcePerfBudget({ calls: r.render.calls, tris: r.render.triangles, dir, hemi, point, spot, rect, casters });
        }

        // Throttle shadow map updates
        if (this._shadowUpdateInterval && this._shadowUpdateInterval > 0) {
            this._shadowFrame++;
            if (this._shadowFrame % this._shadowUpdateInterval === 0) {
                this.renderer.shadowMap.needsUpdate = true;
            }
        }

        // Update logic
        this.map.update(delta);
        this.champion.update(delta, this.map.getWalls()); // Fixed: getObstacles -> getWalls
        this.camera.update(delta);
        this.gui.update();
        this.vfx.update(delta);
        this.waveManager.update(delta, this.gameTime);

        // Update Minions and prune dead/inactive
        // Alternate iteration order to prevent "First Strike" bias (Red winning due to backward loop)
        const updateMinion = (i) => {
            const minion = this.minions[i];
            if (!minion || minion.stats?.dead || !minion.active) {
                this.minions.splice(i, 1);
                return true; // removed
            }
            const enemies = [];
            // Optimization: Build enemy list once per frame? No, relative to minion.
            // But we can filter efficiently.
            if (this.minions) {
                for (const m of this.minions) {
                    if (m.team !== minion.team && m !== minion) enemies.push(m);
                }
            }
            if (this.map.towers) {
                for (const t of this.map.towers) {
                    if (t.team !== minion.team) enemies.push(t);
                }
            }
            if (this.map.nexuses) {
                for (const n of this.map.nexuses) {
                    if (n.team !== minion.team) enemies.push(n);
                }
            }
            if (this.champion && this.champion.team !== minion.team) enemies.push(this.champion);

            minion.update(delta, enemies, this);
            return false;
        };

        if (this.frameCount % 2 === 0) {
            // Forward
            for (let i = 0; i < this.minions.length; i++) {
                if (updateMinion(i)) i--;
            }
        } else {
            // Backward
            for (let i = this.minions.length - 1; i >= 0; i--) {
                updateMinion(i);
            }
        }

        // Update Towers
        if (this.map.towers) {
            for (const tower of this.map.towers) {
                tower.update(delta, this.champion, this);
            }
        }

        // Update Nexuses
        if (this.map.nexuses) {
            for (const nexus of this.map.nexuses) {
                nexus.update(delta);
            }
        }

        // Update Projectiles (Global)
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const projectile = this.projectiles[i];
            projectile.update(delta);
            // Check if projectile is inactive (using .active property from Projectile.js)
            if (!projectile.active) {
                this.projectiles.splice(i, 1);
            }
        }

        // Update Light Pool
        if (!window.RIFT_PERF.disableProjectileLights) {
            this.updateProjectileLights();
        } else {
            // Ensure all off
            for (const l of this.lightPool) l.visible = false;
        }
    }

    // Best-practice runtime budget guardrails. Degrade gracefully when budgets are exceeded.
    enforcePerfBudget({ calls, tris, dir, hemi, point, spot, rect, casters }) {
        const PERF = window.RIFT_PERF || {};
        // Triangle budget
        if (tris > 4_000_000) {
            // Lower DPR slightly to rescue fill rate
            const dpr = Math.max(1.0, (PERF.dpr || 1.25) - 0.1);
            if (dpr !== PERF.dpr) { PERF.dpr = dpr; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, dpr)); }
        }
        // Draw call budget
        if (calls > 2500) {
            // Tighten particles
            if (this.vfx && this.vfx.maxParticles > 800) this.vfx.setPerfConfig({ maxParticles: 800, trailModulo: Math.max(this.vfx.trailModulo, 3) });
        }
        // Light budget
        const totalLights = (dir | 0) + (hemi | 0) + (point | 0) + (spot | 0) + (rect | 0);
        if (totalLights > 64 || point > 32 || spot > 16) {
            // Disable traffic lights and switch street lights to emissive
            PERF.disableTrafficPointLights = true;
            if (this.map?.setTrafficPointLightsEnabled) this.map.setTrafficPointLightsEnabled(false);
            PERF.streetLightsMode = 'emissive';
            if (this.map?.setStreetLightsMode) { this.map.ensureStreetLights(); this.map.setStreetLightsMode('emissive'); this.map.setStreetLightsEnabled(true); }
        }
        // If still high, disable tower crystal light
        if (point > 40) {
            PERF.disableTowerPointLights = true;
            if (this.map?.towers) this.map.towers.forEach(t => t?.setCrystalLightEnabled?.(false));
        }
    }

    render() {
        // If post-processing is disabled (performance mode), render raw
        if (window.RIFT_PERF.disablePost || !this.finalComposer || !this.bloomComposer) {
            this.renderer.render(this.scene, this.camera.instance);
            if (!this._firstFrameRendered) {
                this._firstFrameRendered = true;
                try { window.dispatchEvent(new CustomEvent('rift:ready')); } catch { }
            }
            return;
        }

        // Selective bloom: render bloom layer only, then full scene with mix
        const cam = this.camera.instance;
        const prevMask = cam.layers.mask;
        // Bloom layer
        cam.layers.set(this.BLOOM_SCENE);
        this.bloomComposer.render();
        // Base scene
        cam.layers.set(0);
        this.finalComposer.render();
        // Restore
        cam.layers.mask = prevMask;
        if (!this._firstFrameRendered) {
            this._firstFrameRendered = true;
            try { window.dispatchEvent(new CustomEvent('rift:ready')); } catch { }
        }
    }

    dispose() {
        // Stop the loop if it's running on this renderer
        this.renderer.setAnimationLoop(null);

        // Clean up DOM
        if (this.attackCursorEl && this.attackCursorEl.parentNode) this.attackCursorEl.parentNode.removeChild(this.attackCursorEl);
        if (this.fpsDiv && this.fpsDiv.parentNode) this.fpsDiv.parentNode.removeChild(this.fpsDiv);
        if (this.gameOverDiv && this.gameOverDiv.parentNode) this.gameOverDiv.parentNode.removeChild(this.gameOverDiv);

        // Remove listeners
        if (this._onResize) { window.removeEventListener('resize', this._onResize); this._onResize = null; }
        if (this._onKeydown) { window.removeEventListener('keydown', this._onKeydown); this._onKeydown = null; }

        // Dispose debug gui
        if (this.debug && this.debug.gui && typeof this.debug.gui.destroy === 'function') {
            try { this.debug.gui.destroy(); } catch { }
        }

        // Dispose VFX overlay and particles
        if (this.vfx && typeof this.vfx.dispose === 'function') {
            this.vfx.dispose();
        }

        // Dispose post chain render targets and helper sun mesh
        if (this.finalComposer || this.bloomComposer) {
            if (this._sunMeshRef) {
                this.scene.remove(this._sunMeshRef);
                try { this._sunMeshRef.geometry.dispose(); } catch { }
                try { this._sunMeshRef.material.dispose(); } catch { }
                this._sunMeshRef = null;
            }
            const disposeComposer = (comp) => {
                if (!comp) return;
                try { if (comp.renderTarget1) comp.renderTarget1.dispose(); } catch { }
                try { if (comp.renderTarget2) comp.renderTarget2.dispose(); } catch { }
            };
            disposeComposer(this.bloomComposer);
            disposeComposer(this.finalComposer);
            this.bloomComposer = null;
            this.finalComposer = null;
        }

        // Note: We do NOT dispose the renderer if it was passed in options, 
        // but if we created it, we might want to. 
        // For DemoMode, we reuse the renderer, so we just clear the scene.

        // Dispose scene objects?
        // This is a simplified dispose. Real app needs thorough cleanup.
        // Dispose starfield
        if (this._starMeshRef) {
            this.scene.remove(this._starMeshRef);
            try { this._starMeshRef.geometry.dispose(); } catch { }
            try { this._starMeshRef.material.dispose(); } catch { }
            this._starMeshRef = null;
        }
        this.scene.clear();
    }

    onWindowResize() {
        this.camera.instance.aspect = window.innerWidth / window.innerHeight;
        this.camera.instance.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        if (this.finalComposer) this.finalComposer.setSize(window.innerWidth, window.innerHeight);
        if (this.bloomComposer) this.bloomComposer.setSize(window.innerWidth, window.innerHeight);
        if (this._ssaoPass) this._ssaoPass.setSize(window.innerWidth, window.innerHeight);
        if (this._dofPass && this._dofPass.renderTargetDepth) {
            this._dofPass.renderTargetDepth.setSize(window.innerWidth, window.innerHeight);
            this._dofPass.renderTargetColor.setSize(window.innerWidth, window.innerHeight);
        }
        if (this._anamorphicPass) this._anamorphicPass.setSize(window.innerWidth, window.innerHeight);
    }

    // Apply current window.RIFT_PERF settings without overriding them.
    applyPerfSettings() {
        const PERF = window.RIFT_PERF || {};
        // DPR
        const targetDpr = Math.min(window.devicePixelRatio, PERF.dpr || 1);
        this.renderer.setPixelRatio(targetDpr);
        // Shadows
        const type = (PERF.shadowType === 'PCF') ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
        this.renderer.shadowMap.type = type;
        const size = PERF.shadowMapSize || 1024;
        let dirLightRef = this._dirLightRef;
        if (dirLightRef && dirLightRef.shadow && dirLightRef.shadow.mapSize) {
            if (dirLightRef.shadow.mapSize.width !== size || dirLightRef.shadow.mapSize.height !== size) {
                dirLightRef.shadow.mapSize.width = size;
                dirLightRef.shadow.mapSize.height = size;
                if (dirLightRef.shadow.map) dirLightRef.shadow.map.dispose();
                dirLightRef.shadow.needsUpdate = true;
            }
        }
        // Traffic spotlights
        if (this.map && typeof this.map.setTrafficSpotlightsEnabled === 'function') {
            this.map.setTrafficSpotlightsEnabled(!PERF.disableTrafficSpotlights);
        }
        // Traffic point lights (head/tail/strobe)
        if (this.map && typeof this.map.setTrafficPointLightsEnabled === 'function') {
            this.map.setTrafficPointLightsEnabled(!PERF.disableTrafficPointLights);
        }
        // Street lights mode
        if (this.map && typeof this.map.setStreetLightsMode === 'function') {
            this.map.ensureStreetLights();
            this.map.setStreetLightsMode(PERF.streetLightsMode || 'emissive');
            this.map.setStreetLightsEnabled(true);
        }
        // Post-processing params
        if (this._bloomPass) {
            if (typeof PERF.bloomStrength === 'number') this._bloomPass.strength = PERF.bloomStrength;
            if (typeof PERF.bloomRadius === 'number') this._bloomPass.radius = PERF.bloomRadius;
            if (typeof PERF.bloomThreshold === 'number') this._bloomPass.threshold = PERF.bloomThreshold;
        }
        if (this._godRaysPass) {
            // Force OFF on mobile
            if (window.innerWidth < 768) {
                this._godRaysPass.enabled = false;
            } else {
                this._godRaysPass.enabled = !PERF.disablePost && this._godRaysPass.enabled;
            }
        }
        if (this._mixPass && this._mixPass.uniforms) {
            if (typeof PERF.bloomMixStrength === 'number' && this._mixPass.uniforms.bloomStrength) this._mixPass.uniforms.bloomStrength.value = PERF.bloomMixStrength;
            if (typeof PERF.exposure === 'number' && this._mixPass.uniforms.exposure) this._mixPass.uniforms.exposure.value = PERF.exposure;
        }
        if (this._ssaoPass) {
            this._ssaoPass.enabled = !!PERF.enableSSAO && !PERF.disablePost;
            if (typeof PERF.ssaoRadius === 'number') this._ssaoPass.kernelRadius = PERF.ssaoRadius;
            if (typeof PERF.ssaoMinDistance === 'number') this._ssaoPass.minDistance = PERF.ssaoMinDistance;
            if (typeof PERF.ssaoMaxDistance === 'number') this._ssaoPass.maxDistance = PERF.ssaoMaxDistance;
        }
        if (this._dofPass) {
            this._dofPass.enabled = !!PERF.enableDOF && !PERF.disablePost;
            const mat = this._dofPass.materialBokeh; // internal
            if (this._dofPass.uniforms) {
                // Some builds expose uniforms directly
                if (typeof PERF.dofFocus === 'number') this._dofPass.uniforms['focus'].value = PERF.dofFocus;
                if (typeof PERF.dofAperture === 'number') this._dofPass.uniforms['aperture'].value = PERF.dofAperture;
                if (typeof PERF.dofMaxBlur === 'number') this._dofPass.uniforms['maxblur'].value = PERF.dofMaxBlur;
            }
            if (mat && mat.uniforms) {
                if (typeof PERF.dofFocus === 'number') mat.uniforms['focus'].value = PERF.dofFocus;
                if (typeof PERF.dofAperture === 'number') mat.uniforms['aperture'].value = PERF.dofAperture;
                if (typeof PERF.dofMaxBlur === 'number') mat.uniforms['maxblur'].value = PERF.dofMaxBlur;
            }
        }
        if (this._anamorphicPass) {
            this._anamorphicPass.enabled = !PERF.disablePost && !PERF.disableAnamorphic;
        }
        // Tone mapping: when post is on, renderer should not re-tone-map
        this.renderer.toneMapping = PERF.disablePost ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
        if (PERF.disablePost && typeof PERF.exposure === 'number') {
            this.renderer.toneMappingExposure = PERF.exposure;
        }
        // VFX
        if (this.vfx && typeof this.vfx.setPerfConfig === 'function') this.vfx.setPerfConfig(PERF);
        // Update projectile lights visibility for existing projectiles
        if (this.projectiles && Array.isArray(this.projectiles)) {
            for (const p of this.projectiles) {
                if (p && p.light) p.light.visible = !(PERF.disableProjectileLights);
            }
        }

        // Lazy build or dispose post chain depending on flag
        if (!PERF.disablePost && (!this.finalComposer || !this.bloomComposer)) {
            this.initPostChain();
        } else if (PERF.disablePost && (this.finalComposer || this.bloomComposer)) {
            // Dispose to free memory
            if (this._sunMeshRef) {
                this.scene.remove(this._sunMeshRef);
                if (this._sunMeshRef.geometry) this._sunMeshRef.geometry.dispose();
                if (this._sunMeshRef.material) this._sunMeshRef.material.dispose();
                this._sunMeshRef = null;
            }
            const disposeComposer = (comp) => {
                if (!comp) return;
                if (comp.renderTarget1) comp.renderTarget1.dispose();
                if (comp.renderTarget2) comp.renderTarget2.dispose();
            };
            disposeComposer(this.bloomComposer);
            disposeComposer(this.finalComposer);
            this.bloomComposer = null;
            this.finalComposer = null;
            this._bloomPass = null;
            this._godRaysPass = null;
            this._mixPass = null;
            this._ssaoPass = null;
            this._glitchPass = null;
            this._anamorphicPass = null;
            this._dofPass = null;
        }

        // Lens flare only when post is on and allowed
        if (this._lensflareRef) {
            this._lensflareRef.visible = !PERF.disablePost;
        }
    }

    initPostChain() {
        const renderScene = new RenderPass(this.scene, this.camera.instance);
        const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), window.RIFT_PERF.bloomStrength, 0.4, 0.85);
        bloomPass.threshold = window.RIFT_PERF.bloomThreshold ?? 0;
        bloomPass.strength = window.RIFT_PERF.bloomStrength;
        bloomPass.radius = window.RIFT_PERF.bloomRadius;
        this.bloomComposer = new EffectComposer(this.renderer);
        this.bloomComposer.renderToScreen = false;
        this.bloomComposer.addPass(renderScene);
        this.bloomComposer.addPass(bloomPass);
        this._bloomPass = bloomPass;

        this.finalComposer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType }));
        this.finalComposer.addPass(renderScene);

        // Optional SSAO (screen-space AO) for WebGL; cheaper than SSGI
        this._ssaoPass = new SSAOPass(this.scene, this.camera.instance, window.innerWidth, window.innerHeight);
        this._ssaoPass.kernelRadius = window.RIFT_PERF.ssaoRadius ?? 8;
        this._ssaoPass.minDistance = window.RIFT_PERF.ssaoMinDistance ?? 0.005;
        this._ssaoPass.maxDistance = window.RIFT_PERF.ssaoMaxDistance ?? 0.1;
        this._ssaoPass.enabled = !!window.RIFT_PERF.enableSSAO;
        this.finalComposer.addPass(this._ssaoPass);

        const sunPos = new THREE.Vector3(100, 300, 100);
        const sunGeo = new THREE.SphereGeometry(60, 64, 64);
        const sunMat = new THREE.MeshStandardMaterial({ color: 0xaaccff, emissive: 0x5588ff, emissiveIntensity: 1.0, roughness: 0.5 });
        const sunMesh = new THREE.Mesh(sunGeo, sunMat);
        sunMesh.position.copy(sunPos);
        sunMesh.layers.enable(1);
        this.scene.add(sunMesh);
        this._sunMeshRef = sunMesh;

        const godRaysPass = new GodRaysPass(this.scene, this.camera.instance, sunPos, { bgColor: 0x000511, sunColor: 0xaaccff, intensity: 0.2 });
        godRaysPass.enabled = false; // disabled by default; enable via GUI if desired
        this.finalComposer.addPass(godRaysPass);
        this._godRaysPass = godRaysPass;

        const mixPass = new ShaderPass(
            new THREE.ShaderMaterial({
                uniforms: { baseTexture: { value: null }, bloomTexture: { value: this.bloomComposer.renderTarget2.texture }, bloomStrength: { value: window.RIFT_PERF.bloomMixStrength }, exposure: { value: window.RIFT_PERF.exposure ?? 1.4 } },
                vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
                fragmentShader: `uniform sampler2D baseTexture; uniform sampler2D bloomTexture; uniform float bloomStrength; uniform float exposure; varying vec2 vUv; void main(){ vec4 base = texture2D(baseTexture, vUv); vec4 bloom = texture2D(bloomTexture, vUv); gl_FragColor = vec4(base.rgb * exposure + bloom.rgb * bloomStrength, base.a); }`,
                defines: {}
            }), 'baseTexture'
        );
        mixPass.needsSwap = true;
        this.finalComposer.addPass(mixPass);
        this._mixPass = mixPass;

        // Subtle Depth-of-Field (cheap Bokeh)
        const dofParams = {
            focus: window.RIFT_PERF.dofFocus ?? 80,
            aperture: window.RIFT_PERF.dofAperture ?? 0.00008,
            maxblur: window.RIFT_PERF.dofMaxBlur ?? 0.002,
            width: window.innerWidth,
            height: window.innerHeight
        };
        this._dofPass = new BokehPass(this.scene, this.camera.instance, dofParams);
        this._dofPass.enabled = !!window.RIFT_PERF.enableDOF;
        this.finalComposer.addPass(this._dofPass);

        // Cinematic color/grain/vignette (disabled by default; toggled during helicopter shots)
        this._sepiaPass = new ShaderPass(SepiaShader);
        this._sepiaPass.enabled = false;
        this._sepiaPass.uniforms['amount'].value = 0.35;
        this.finalComposer.addPass(this._sepiaPass);

        this._filmPass = new FilmPass(0.2, false);
        this._filmPass.enabled = false;
        this.finalComposer.addPass(this._filmPass);

        this._vignettePass = new ShaderPass(VignetteShader);
        this._vignettePass.enabled = false;
        this._vignettePass.uniforms['offset'].value = 1.2;
        this._vignettePass.uniforms['darkness'].value = 0.6;
        this.finalComposer.addPass(this._vignettePass);

        // Anamorphic Flares
        const anamorphicPass = new AnamorphicPass(1.0, 1.2); // Strength, Threshold
        this.finalComposer.addPass(anamorphicPass);
        this._anamorphicPass = anamorphicPass;

        // Glitch transition pass (disabled by default)
        this._glitchPass = new GlitchPass();
        this._glitchPass.enabled = false;
        this.finalComposer.addPass(this._glitchPass);
        const outputPass = new OutputPass();
        this.finalComposer.addPass(outputPass);
        this.composer = this.finalComposer;
    }

    triggerGlitch(duration = 0.45, wild = false) {
        // Ensure post is enabled
        const prevPostDisabled = !!window.RIFT_PERF.disablePost;
        if (prevPostDisabled) {
            window.RIFT_PERF.disablePost = false;
            this.applyPerfSettings();
        }
        if (!this._glitchPass) return;
        this._glitchPass.goWild = !!wild;
        this._glitchPass.enabled = true;
        setTimeout(() => {
            if (this._glitchPass) this._glitchPass.enabled = false;
            if (prevPostDisabled) {
                window.RIFT_PERF.disablePost = true;
                this.applyPerfSettings();
            }
        }, Math.max(100, duration * 1000));
    }

    // Soft crossfade (to black and back) that does not require post-processing
    crossfade(totalDuration = 0.6, color = '#000000', midpoint = 0.5) {
        if (!this._fadeOverlay) {
            const ov = document.createElement('div');
            ov.style.position = 'fixed';
            ov.style.left = '0';
            ov.style.top = '0';
            ov.style.width = '100%';
            ov.style.height = '100%';
            ov.style.pointerEvents = 'none';
            ov.style.background = color;
            ov.style.opacity = '0';
            ov.style.transition = 'none';
            ov.style.zIndex = '2000';
            ov.style.display = 'none';
            document.body.appendChild(ov);
            this._fadeOverlay = ov;
        }
        const ov = this._fadeOverlay;
        ov.style.background = color;
        ov.style.display = 'block';
        let start = null;
        const mid = Math.max(0.1, Math.min(0.9, midpoint));
        const dur = Math.max(0.1, totalDuration);
        const animate = (ts) => {
            if (start === null) start = ts;
            const t = Math.min(1, (ts - start) / (dur * 1000));
            // ease in/out
            const ease = (x) => x * x * (3 - 2 * x);
            let a;
            if (t < mid) {
                a = ease(t / mid); // fade to black
            } else {
                a = ease(1 - (t - mid) / (1 - mid)); // fade back
            }
            ov.style.opacity = String(a);
            if (t < 1) {
                requestAnimationFrame(animate);
            } else {
                ov.style.display = 'none';
            }
        };
        requestAnimationFrame(animate);
    }

    setCinemaBars(enabled) {
        if (!this._cinemaOverlay) {
            const overlay = document.createElement('div');
            overlay.style.position = 'fixed';
            overlay.style.left = '0';
            overlay.style.top = '0';
            overlay.style.width = '100%';
            overlay.style.height = '100%';
            overlay.style.pointerEvents = 'none';
            // Keep bars below UI overlays (GUI z-index 3000) but above the canvas
            overlay.style.zIndex = '1200';
            overlay.style.opacity = '1';
            overlay.style.transition = 'opacity 400ms ease';
            const top = document.createElement('div');
            top.style.position = 'absolute';
            top.style.left = '0';
            top.style.top = '0';
            top.style.width = '100%';
            top.style.height = '8%';
            top.style.background = 'rgba(0,0,0,0.95)';
            const bottom = document.createElement('div');
            bottom.style.position = 'absolute';
            bottom.style.left = '0';
            bottom.style.bottom = '0';
            bottom.style.width = '100%';
            bottom.style.height = '8%';
            bottom.style.background = 'rgba(0,0,0,0.95)';
            overlay.appendChild(top);
            overlay.appendChild(bottom);
            document.body.appendChild(overlay);
            this._cinemaOverlay = overlay;
        }
        this._cinemaOverlay.style.display = enabled ? 'block' : 'none';
        this._cinemaOverlay.style.opacity = enabled ? '1' : '0';
    }

    setCinematicFilter(enabled) {
        const prevPostDisabled = !!window.RIFT_PERF.disablePost;
        if (enabled && prevPostDisabled) {
            window.RIFT_PERF.disablePost = false;
            this.applyPerfSettings();
        }
        if (this._sepiaPass) this._sepiaPass.enabled = !!enabled;
        if (this._filmPass) this._filmPass.enabled = !!enabled;
        if (this._vignettePass) this._vignettePass.enabled = !!enabled;
        if (!enabled && prevPostDisabled) {
            window.RIFT_PERF.disablePost = true;
            this.applyPerfSettings();
        }
    }

    fadeOutCinemaBars(duration = 600) {
        if (!this._cinemaOverlay) return;
        const ov = this._cinemaOverlay;
        ov.style.transition = `opacity ${Math.max(100, duration)}ms ease`;
        ov.style.opacity = '0';
        setTimeout(() => { ov.style.display = 'none'; }, Math.max(120, duration + 40));
    }
    gameOver(winner) {
        // Simple overlay
        const div = document.createElement('div');
        div.style.position = 'absolute';
        div.style.top = '50%';
        div.style.left = '50%';
        div.style.transform = 'translate(-50%, -50%)';
        div.style.color = winner === 'blue' ? '#4444ff' : '#ff4444';
        div.style.fontFamily = '"Jura", sans-serif';
        div.style.fontSize = '64px';
        div.style.fontWeight = 'bold';
        div.style.textShadow = '0 0 10px black';
        div.innerText = `${winner.toUpperCase()} WINS!`;
        this.container.appendChild(div);
        this.gameOverDiv = div;

        // If external handler provided (e.g. DemoMode), call it and don't stop loop
        if (this.onGameOver) {
            this.onGameOver(winner);
            return;
        }

        this.renderer.setAnimationLoop(null); // Stop loop
    }

    createFlareTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
        gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
        gradient.addColorStop(0.2, 'rgba(255, 255, 255, 0.6)');
        gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.2)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 128, 128);
        const texture = new THREE.CanvasTexture(canvas);
        return texture;
    }

    createStarfield() {
        const starsGeometry = new THREE.BufferGeometry();
        const starsCount = window.RIFT_PERF && window.RIFT_PERF.enabled ? 2000 : 3000;
        const posArray = new Float32Array(starsCount * 3);

        for (let i = 0; i < starsCount * 3; i += 3) {
            // Distribute stars on a large sphere
            const r = 900 + Math.random() * 600; // Distance 900-1500
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);

            posArray[i] = r * Math.sin(phi) * Math.cos(theta);
            posArray[i + 1] = r * Math.sin(phi) * Math.sin(theta);
            posArray[i + 2] = r * Math.cos(phi);
        }

        starsGeometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
        const starsMaterial = new THREE.PointsMaterial({
            size: 2.0,
            color: 0xffffff,
            transparent: true,
            opacity: 0.8,
            sizeAttenuation: true
        });

        const starMesh = new THREE.Points(starsGeometry, starsMaterial);
        this.scene.add(starMesh);
        this._starMeshRef = starMesh;
    }

    togglePerformanceMode() {
        this.applyPerformanceMode(!this.performanceMode);
    }

    applyPerformanceMode(enabled) {
        this.performanceMode = enabled;
        const isMobile = window.innerWidth < 768;

        // Update global for other modules (projectiles, VFX, etc.)
        if (enabled) {
            window.RIFT_PERF.enabled = true;
            window.RIFT_PERF.dpr = isMobile ? 1.0 : 1.5;
            window.RIFT_PERF.shadowMapSize = 1024;
            window.RIFT_PERF.shadowType = 'PCF';
            window.RIFT_PERF.disableProjectileLights = true;
            window.RIFT_PERF.disableTrafficSpotlights = true;

            if (isMobile) {
                // On mobile, user requested Anamorphic ONLY.
                // We must keep Post enabled, but kill expensive passes.
                window.RIFT_PERF.disablePost = false;
                window.RIFT_PERF.bloomStrength = 0;
                window.RIFT_PERF.bloomMixStrength = 0;
                window.RIFT_PERF.enableDOF = false;
                window.RIFT_PERF.enableSSAO = false;
                window.RIFT_PERF.disableAnamorphic = false;
            } else {
                // On desktop performance mode, just kill everything for max FPS
                window.RIFT_PERF.disablePost = true;
                window.RIFT_PERF.bloomStrength = 0.8; // stored for toggle back
            }

            window.RIFT_PERF.trailModulo = 3; // every 3rd frame
            window.RIFT_PERF.maxParticles = 600;
        } else {
            window.RIFT_PERF.enabled = false;
            window.RIFT_PERF.dpr = 2.0;
            window.RIFT_PERF.shadowMapSize = 2048;
            window.RIFT_PERF.shadowType = 'PCFSoft';
            window.RIFT_PERF.disableProjectileLights = false;
            window.RIFT_PERF.disableTrafficSpotlights = false;
            window.RIFT_PERF.disablePost = false;

            if (isMobile) {
                // Mobile "High Quality" - still disable haze/heavy stuff, keep anamorphic
                window.RIFT_PERF.bloomStrength = 0;
                window.RIFT_PERF.bloomMixStrength = 0;
                window.RIFT_PERF.enableDOF = false;
                window.RIFT_PERF.enableSSAO = false;
                window.RIFT_PERF.dpr = 1.25;
            } else {
                window.RIFT_PERF.bloomStrength = 1.2;
                window.RIFT_PERF.bloomRadius = 0.35;
                window.RIFT_PERF.bloomMixStrength = 0.8;
            }

            window.RIFT_PERF.trailModulo = 1;
            window.RIFT_PERF.maxParticles = 2000;
        }

        // Apply the current PERF settings to the engine
        this.applyPerfSettings();

        // Propagate perf config to VFX
        if (this.vfx && typeof this.vfx.setPerfConfig === 'function') {
            this.vfx.setPerfConfig(window.RIFT_PERF);
        }

        // Toggle shadows on dynamic small items when enabling perf
        if (enabled) {
            // Minions
            if (this.minions) this.minions.forEach(m => { if (m?.mesh) { m.mesh.castShadow = false; m.mesh.receiveShadow = false; } });
            // Projectiles
            if (this.projectiles) this.projectiles.forEach(p => { if (p?.mesh) { p.mesh.castShadow = false; p.mesh.receiveShadow = false; } if (p?.light) { p.light.visible = !window.RIFT_PERF.disableProjectileLights; } });
            // Tower plates
            if (this.map?.towers) this.map.towers.forEach(t => { if (t?.plates) t.plates.forEach(pl => { pl.castShadow = false; pl.receiveShadow = false; }); });
        }

        // Towers: enable/disable crystal point lights
        if (this.map?.towers) {
            const want = !window.RIFT_PERF.disableTowerPointLights;
            for (const t of this.map.towers) {
                if (t && typeof t.setCrystalLightEnabled === 'function') t.setCrystalLightEnabled(want);
            }
        }
    }


    updateProjectileLights() {
        if (!this.projectiles.length) {
            for (const l of this.lightPool) l.visible = false;
            return;
        }

        // 1. Find candidates (active projectiles)
        const camPos = this.camera.instance.position;

        // Create a lightweight list of { proj, distSq }
        const candidates = [];
        for (const p of this.projectiles) {
            if (!p.active) continue;
            const d2 = p.position.distanceToSquared(camPos);
            if (d2 < 2500) { // 50m range check
                candidates.push({ p, d2 });
            }
        }

        // Sort by distance (ascending)
        candidates.sort((a, b) => a.d2 - b.d2);

        // Assign lights
        const count = Math.min(candidates.length, this.lightPool.length);
        for (let i = 0; i < this.lightPool.length; i++) {
            const light = this.lightPool[i];
            if (i < count) {
                const { p } = candidates[i];
                light.visible = true;
                light.position.copy(p.position);
                light.color.set(p.color);
                // Pulse intensity slightly for "alive" feel
                light.intensity = 2.0 + Math.sin(this.gameTime * 10 + i) * 0.5;
            } else {
                light.visible = false;
            }
        }
    }
}
