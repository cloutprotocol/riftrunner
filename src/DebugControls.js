import { GUI as DatGUI } from 'three/addons/libs/lil-gui.module.min.js';

export class DebugControls {
    constructor(game) {
        this.game = game;
        this.gui = new DatGUI({ title: 'Rift Debug' });
        this.gui.domElement.style.zIndex = '1002';
        this._build();

        // Toggle visibility with G
        window.addEventListener('keydown', (e) => {
            if (e.code === 'KeyG') {
                if (this.gui._hidden) this.gui.show(); else this.gui.hide();
            }
        });
    }

    _build() {
        const g = this.gui;
        const PERF = window.RIFT_PERF || {};

        // Post
        const fPost = g.addFolder('Post');
        const postParams = {
            postEnabled: !(PERF.disablePost),
            bloomEnabled: this.game._bloomPass ? this.game._bloomPass.enabled : true,
            bloomStrength: PERF.bloomStrength ?? 0.25,
            bloomRadius: PERF.bloomRadius ?? 0.35,
            bloomThreshold: PERF.bloomThreshold ?? 0.0,
            bloomMixStrength: PERF.bloomMixStrength ?? 0.8,
            exposure: (window.RIFT_PERF && typeof window.RIFT_PERF.exposure === 'number') ? window.RIFT_PERF.exposure : (this.game.renderer.toneMappingExposure ?? 1.4),
            godRaysEnabled: this.game._godRaysPass ? this.game._godRaysPass.enabled : true,
            godRaysIntensity: this.game._godRaysPass ? (this.game._godRaysPass.godrayCombineUniforms?.fGodRayIntensity?.value ?? 0.5) : 0.5,
            anamorphicEnabled: !(window.RIFT_PERF && window.RIFT_PERF.disableAnamorphic),
            ssaoEnabled: !!(window.RIFT_PERF && window.RIFT_PERF.enableSSAO),
            ssaoRadius: window.RIFT_PERF?.ssaoRadius ?? 8,
            ssaoMinDistance: window.RIFT_PERF?.ssaoMinDistance ?? 0.005,
            ssaoMaxDistance: window.RIFT_PERF?.ssaoMaxDistance ?? 0.1,
            dofEnabled: !!(window.RIFT_PERF && window.RIFT_PERF.enableDOF),
            dofFocus: window.RIFT_PERF?.dofFocus ?? 80,
            dofAperture: window.RIFT_PERF?.dofAperture ?? 0.00008,
            dofMaxBlur: window.RIFT_PERF?.dofMaxBlur ?? 0.002,
        };

        fPost.add(postParams, 'postEnabled').name('Enable Post').onChange((v) => {
            window.RIFT_PERF.disablePost = !v;
            this.game.applyPerfSettings();
        });
        // Smart combo: avoid strong Bloom + God Rays together
        fPost.add(postParams, 'bloomEnabled').name('Enable Bloom').onChange((v) => {
            if (this.game._bloomPass) this.game._bloomPass.enabled = v;
            if (v && this.game._godRaysPass && this.game._godRaysPass.enabled) {
                // soften bloom when god rays enabled
                const ns = Math.min(postParams.bloomStrength, 0.9);
                window.RIFT_PERF.bloomStrength = ns;
                if (this.game._bloomPass) this.game._bloomPass.strength = ns;
            }
        });
        fPost.add(postParams, 'bloomStrength', 0.0, 2.5, 0.01).onChange((v) => {
            window.RIFT_PERF.bloomStrength = v; if (this.game._bloomPass) this.game._bloomPass.strength = v;
        });
        fPost.add(postParams, 'bloomRadius', 0.0, 1.5, 0.01).onChange((v) => {
            window.RIFT_PERF.bloomRadius = v; if (this.game._bloomPass) this.game._bloomPass.radius = v;
        });
        fPost.add(postParams, 'bloomThreshold', 0.0, 1.0, 0.001).onChange((v) => {
            window.RIFT_PERF.bloomThreshold = v; if (this.game._bloomPass) this.game._bloomPass.threshold = v;
        });
        fPost.add(postParams, 'bloomMixStrength', 0.0, 2.0, 0.01).name('Bloom Mix').onChange((v) => {
            window.RIFT_PERF.bloomMixStrength = v; if (this.game._mixPass) this.game._mixPass.uniforms.bloomStrength.value = v;
        });
        fPost.add(postParams, 'exposure', 0.1, 2.5, 0.01).onChange((v) => {
            window.RIFT_PERF.exposure = v;
            // Apply to renderer when post is off
            this.game.renderer.toneMappingExposure = v;
            // Apply to post mix when post is on
            if (this.game._mixPass && this.game._mixPass.uniforms && this.game._mixPass.uniforms.exposure) {
                this.game._mixPass.uniforms.exposure.value = v;
            }
        });
        fPost.add(postParams, 'godRaysEnabled').name('God Rays').onChange((v) => {
            if (this.game._godRaysPass) this.game._godRaysPass.enabled = v;
            if (v && this.game._bloomPass && this.game._bloomPass.enabled) {
                // auto-trim bloom when rays enabled
                const ns = Math.min(window.RIFT_PERF.bloomStrength ?? 1.2, 0.9);
                window.RIFT_PERF.bloomStrength = ns;
                this.game._bloomPass.strength = ns;
            }
        });
        fPost.add(postParams, 'anamorphicEnabled').name('Anamorphic').onChange((v) => {
            window.RIFT_PERF.disableAnamorphic = !v; this.game.applyPerfSettings();
        });
        // SSAO
        fPost.add(postParams, 'ssaoEnabled').name('SSAO').onChange((v) => {
            window.RIFT_PERF.enableSSAO = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'ssaoRadius', 1, 16, 1).name('SSAO Radius').onChange((v) => {
            window.RIFT_PERF.ssaoRadius = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'ssaoMinDistance', 0.001, 0.05, 0.001).name('SSAO MinDist').onChange((v) => {
            window.RIFT_PERF.ssaoMinDistance = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'ssaoMaxDistance', 0.05, 0.5, 0.01).name('SSAO MaxDist').onChange((v) => {
            window.RIFT_PERF.ssaoMaxDistance = v; this.game.applyPerfSettings();
        });
        // Depth of Field (cheap)
        fPost.add(postParams, 'dofEnabled').name('Depth of Field').onChange((v) => {
            window.RIFT_PERF.enableDOF = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'dofFocus', 10, 200, 1).name('DOF Focus').onChange((v) => {
            window.RIFT_PERF.dofFocus = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'dofAperture', 0.00001, 0.0003, 0.00001).name('DOF Aperture').onChange((v) => {
            window.RIFT_PERF.dofAperture = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'dofMaxBlur', 0.0, 0.01, 0.0005).name('DOF MaxBlur').onChange((v) => {
            window.RIFT_PERF.dofMaxBlur = v; this.game.applyPerfSettings();
        });
        fPost.add(postParams, 'godRaysIntensity', 0.0, 2.0, 0.01).name('Rays Intensity').onChange((v) => {
            if (this.game._godRaysPass && this.game._godRaysPass.godrayCombineUniforms) {
                this.game._godRaysPass.godrayCombineUniforms.fGodRayIntensity.value = v;
            }
        });
        fPost.open();

        // Fog
        const fFog = g.addFolder('Fog');
        const fog = this.game.scene.fog;
        const fogParams = {
            density: fog?.density ?? 0.0015,
            color: `#${(fog?.color?.getHexString?.() ?? '000000')}`
        };
        if (fog) {
            fFog.add(fogParams, 'density', 0.0, 0.01, 0.0001).onChange((v) => {
                fog.density = v;
            });
            fFog.addColor(fogParams, 'color').onChange((v) => {
                fog.color.set(v);
            });
            fFog.open();
        }

        // Lighting
        const fLight = g.addFolder('Lighting');
        const lParams = {
            ambientIntensity: this.game._ambientLightRef?.intensity ?? 1.0,
            ambientColor: `#${(this.game._ambientLightRef?.color?.getHexString?.() ?? 'ffffff')}`,
            sunIntensity: this.game._dirLightRef?.intensity ?? 2.0,
            hemiIntensity: this.game._hemiLightRef?.intensity ?? 1.0
        };
        if (this.game._ambientLightRef) {
            fLight.add(lParams, 'ambientIntensity', 0.0, 3.0, 0.01).onChange((v) => { this.game._ambientLightRef.intensity = v; });
            fLight.addColor(lParams, 'ambientColor').onChange((v) => { this.game._ambientLightRef.color.set(v); });
        }
        if (this.game._dirLightRef) fLight.add(lParams, 'sunIntensity', 0.0, 5.0, 0.01).onChange((v) => { this.game._dirLightRef.intensity = v; });
        if (this.game._hemiLightRef) fLight.add(lParams, 'hemiIntensity', 0.0, 5.0, 0.01).onChange((v) => { this.game._hemiLightRef.intensity = v; });

        // Perf & VFX
        const fPerf = g.addFolder('Perf & VFX');
        const perfParams = {
            perfMode: !!this.game.performanceMode,
            pixelRatio: PERF.dpr ?? 2.0,
            shadowType: PERF.shadowType || 'PCF',
            shadowMapSize: PERF.shadowMapSize || 1024,
            shadowUpdateInterval: PERF.shadowUpdateInterval || 2,
            shadowFrustumHalf: PERF.shadowFrustumHalf || 190,
            shadowNear: PERF.shadowNear || 20,
            shadowFar: PERF.shadowFar || 400,
            projectileLights: !(PERF.disableProjectileLights),
            trafficSpotlights: !(PERF.disableTrafficSpotlights),
            trailModulo: this.game.vfx?.trailModulo ?? 1,
            maxParticles: this.game.vfx?.maxParticles ?? 2000,
            minionVfxLite: PERF.minionVfxLite ?? true,
            minionDamageNumbers: PERF.minionDamageNumbers ?? false,
            cleaveEnabled: PERF.cleaveEnabled ?? true,
            cleaveRadius: PERF.cleaveRadius ?? 3.5,
            cleavePct: PERF.cleavePct ?? 0.35
        };
        fPerf.add(perfParams, 'perfMode').name('Performance Mode').onChange((v) => {
            this.game.applyPerformanceMode(v);
        });
        fPerf.add(perfParams, 'pixelRatio', 0.5, 2.0, 0.05).name('Max DPR').onChange((v) => {
            window.RIFT_PERF.dpr = v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'shadowType', ['PCFSoft', 'PCF']).onChange((v) => {
            window.RIFT_PERF.shadowType = v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'shadowMapSize', [512, 1024, 1536, 2048]).onChange((v) => {
            window.RIFT_PERF.shadowMapSize = Number(v); this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'shadowUpdateInterval', 1, 6, 1).name('Shadow Update N').onChange((v) => {
            window.RIFT_PERF.shadowUpdateInterval = v; this.game.applyPerfSettings();
        });
        // Frustum tuning (dir light)
        fPerf.add(perfParams, 'shadowFrustumHalf', 120, 220, 1).name('Shadow Half Extent').onChange((v) => {
            window.RIFT_PERF.shadowFrustumHalf = v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'shadowNear', 5, 50, 1).name('Shadow Near').onChange((v) => {
            window.RIFT_PERF.shadowNear = v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'shadowFar', 200, 600, 10).name('Shadow Far').onChange((v) => {
            window.RIFT_PERF.shadowFar = v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'projectileLights').name('Projectile Lights').onChange((v) => {
            window.RIFT_PERF.disableProjectileLights = !v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'trafficSpotlights').name('Traffic Spotlights').onChange((v) => {
            window.RIFT_PERF.disableTrafficSpotlights = !v; this.game.applyPerfSettings();
        });
        fPerf.add(perfParams, 'trailModulo', 1, 6, 1).onChange((v) => {
            window.RIFT_PERF.trailModulo = v; if (this.game.vfx) this.game.vfx.setPerfConfig(window.RIFT_PERF);
        });
        fPerf.add(perfParams, 'maxParticles', 50, 4000, 50).onChange((v) => {
            window.RIFT_PERF.maxParticles = v; if (this.game.vfx) this.game.vfx.setPerfConfig(window.RIFT_PERF);
        });
        fPerf.add(perfParams, 'minionVfxLite').name('Minion VFX Lite').onChange((v) => {
            window.RIFT_PERF.minionVfxLite = v;
        });
        fPerf.add(perfParams, 'minionDamageNumbers').name('Minion Damage #').onChange((v) => {
            window.RIFT_PERF.minionDamageNumbers = v;
        });
        const fCleave = fPerf.addFolder('Champion Cleave');
        fCleave.add(perfParams, 'cleaveEnabled').name('Enabled').onChange((v) => { window.RIFT_PERF.cleaveEnabled = v; });
        fCleave.add(perfParams, 'cleaveRadius', 1.0, 8.0, 0.1).name('Radius').onChange((v) => { window.RIFT_PERF.cleaveRadius = v; });
        fCleave.add(perfParams, 'cleavePct', 0.05, 1.0, 0.05).name('Damage %').onChange((v) => { window.RIFT_PERF.cleavePct = v; });

        fPerf.open();

        // Presets & Persistence
        const fPresets = g.addFolder('Presets');
        const api = {
            cinematic: () => this.applyPreset('cinematic'),
            cinematicPlus: () => this.applyPreset('cinematicPlus'),
            balanced: () => this.applyPreset('balanced'),
            maxfps: () => this.applyPreset('maxfps'),
            save: () => this.saveToStorage(),
            load: () => this.loadFromStorage(true),
            reset: () => this.resetDefaults()
        };
        fPresets.add(api, 'cinematic').name('Cinematic');
        fPresets.add(api, 'cinematicPlus').name('Cinematic+');
        fPresets.add(api, 'balanced').name('Balanced');
        fPresets.add(api, 'maxfps').name('Max FPS');
        fPresets.add(api, 'save').name('Save');
        fPresets.add(api, 'load').name('Load');
        fPresets.add(api, 'reset').name('Reset Defaults');
        fPresets.open();

        // Attempt to load saved settings automatically
        this.loadFromStorage(false);
        // Ensure GUI reflects runtime
        if (typeof g.controllersRecursive === 'function') g.controllersRecursive().forEach(c => c.updateDisplay());

        // Auto-collapse for cleaner start
        this.gui.close();
        if (this.gui.folders) {
            this.gui.folders.forEach(f => f.close());
        }

        // Mobile-specific width tweak
        if (window.innerWidth < 768) {
            this.gui.domElement.style.width = '260px';
        }
    }

    // ----- Presets -----
    applyPreset(name) {
        const PERF = window.RIFT_PERF || {};
        const fog = this.game.scene.fog;
        const setGodRaysIntensity = (v) => {
            if (this.game._godRaysPass && this.game._godRaysPass.godrayCombineUniforms) {
                this.game._godRaysPass.godrayCombineUniforms.fGodRayIntensity.value = v;
            }
        };

        if (name === 'cinematic') {
            Object.assign(PERF, {
                enabled: false,
                dpr: 1.1,
                shadowMapSize: 1024,
                shadowType: 'PCF',
                disableProjectileLights: false,
                disableTrafficSpotlights: false,
                disablePost: false,
                exposure: 1.4,
                bloomStrength: 0.25,
                bloomRadius: 0.35,
                bloomThreshold: 0.415,
                bloomMixStrength: 0.65,
                enableSSAO: true,
                ssaoRadius: 4,
                ssaoMinDistance: 0.014,
                ssaoMaxDistance: 0.36,
                enableDOF: true,
                dofFocus: 118,
                dofAperture: 0.00001,
                dofMaxBlur: 0.0065,
                trailModulo: 1,
                maxParticles: 2000
            });
            if (fog) { fog.density = 0.0003; fog.color.set('#054f61'); }
            this.game.renderer.toneMappingExposure = PERF.exposure;
            if (this.game._bloomPass) this.game._bloomPass.enabled = true;
            // Keep god rays disabled by default for cinematic preset (can enable manually)
            if (this.game._godRaysPass) this.game._godRaysPass.enabled = false;
            setGodRaysIntensity(0.5);
            if (this.game._ambientLightRef) this.game._ambientLightRef.intensity = 0.82;
        } else if (name === 'cinematicPlus') {
            Object.assign(PERF, {
                enabled: false,
                dpr: 2.0,
                shadowMapSize: 2048,
                shadowType: 'PCFSoft',
                disableProjectileLights: false,
                disableTrafficSpotlights: false,
                disablePost: false,
                bloomStrength: 1.1,
                bloomRadius: 0.35,
                bloomThreshold: 0.0,
                bloomMixStrength: 0.8,
                trailModulo: 1,
                maxParticles: 2000
            });
            if (fog) { fog.density = 0.0012; fog.color.set('#000511'); }
            this.game.renderer.toneMappingExposure = 1.1;
            if (this.game._bloomPass) this.game._bloomPass.enabled = true;
            if (this.game._godRaysPass) this.game._godRaysPass.enabled = true;
            setGodRaysIntensity(0.6);
            if (this.game._ambientLightRef) this.game._ambientLightRef.intensity = 0.8;
        } else if (name === 'balanced') {
            Object.assign(PERF, {
                enabled: false,
                dpr: 1.1,
                shadowMapSize: 1024,
                shadowType: 'PCF',
                disableProjectileLights: false,
                disableTrafficSpotlights: true,
                disablePost: false,
                exposure: 1.4,
                bloomStrength: 0.25,
                bloomRadius: 0.35,
                bloomThreshold: 0.415,
                bloomMixStrength: 0.65,
                enableSSAO: false,
                enableDOF: false,
                disableAnamorphic: true,
                trailModulo: 2,
                maxParticles: 1200
            });
            if (fog) { fog.density = 0.0003; fog.color.set('#054f61'); }
            this.game.renderer.toneMappingExposure = PERF.exposure;
            if (this.game._bloomPass) this.game._bloomPass.enabled = true;
            if (this.game._godRaysPass) this.game._godRaysPass.enabled = false;
            setGodRaysIntensity(0.4);
            if (this.game._ambientLightRef) this.game._ambientLightRef.intensity = 0.82;
        } else if (name === 'maxfps') {
            Object.assign(PERF, {
                enabled: true,
                dpr: 1.25,
                shadowMapSize: 1024,
                shadowType: 'PCF',
                disableProjectileLights: true,
                disableTrafficSpotlights: true,
                disablePost: true,
                bloomStrength: 0.8,
                bloomRadius: 0.3,
                bloomThreshold: 0.0,
                bloomMixStrength: 0.6,
                trailModulo: 3,
                maxParticles: 600
            });
            if (fog) { fog.density = 0.0009; fog.color.set('#000511'); }
            this.game.renderer.toneMappingExposure = 1.0;
            if (this.game._bloomPass) this.game._bloomPass.enabled = false;
            if (this.game._godRaysPass) this.game._godRaysPass.enabled = false;
            setGodRaysIntensity(0.4);
            if (this.game._ambientLightRef) this.game._ambientLightRef.intensity = 0.6;
        }

        // Apply and refresh GUI
        this.game.applyPerfSettings();
        if (typeof this.gui.controllersRecursive === 'function') this.gui.controllersRecursive().forEach(c => c.updateDisplay());
    }

    // ----- Persistence -----
    getSettingsFromRuntime() {
        const PERF = window.RIFT_PERF || {};
        const fog = this.game.scene.fog;
        return {
            perf: { ...PERF },
            fogDensity: fog?.density ?? 0,
            fogColor: `#${(fog?.color?.getHexString?.() ?? '000000')}`,
            exposure: this.game.renderer.toneMappingExposure ?? 1.0,
            bloomEnabled: !!(this.game._bloomPass && this.game._bloomPass.enabled),
            bloomMixStrength: this.game._mixPass?.uniforms?.bloomStrength?.value ?? 0.8,
            godRaysEnabled: !!(this.game._godRaysPass && this.game._godRaysPass.enabled),
            godRaysIntensity: (this.game._godRaysPass && this.game._godRaysPass.godrayCombineUniforms) ? this.game._godRaysPass.godrayCombineUniforms.fGodRayIntensity.value : 0.5,
            ambientIntensity: this.game._ambientLightRef?.intensity ?? 0.8,
            ambientColor: `#${(this.game._ambientLightRef?.color?.getHexString?.() ?? 'ffffff')}`,
            sunIntensity: this.game._dirLightRef?.intensity ?? 2.0,
            hemiIntensity: this.game._hemiLightRef?.intensity ?? 1.0
        };
    }

    applySettings(obj) {
        if (!obj) return;
        const { perf, fogDensity, fogColor, exposure, bloomEnabled, bloomMixStrength, godRaysEnabled, godRaysIntensity, ambientIntensity, ambientColor, sunIntensity, hemiIntensity } = obj;
        if (perf) Object.assign(window.RIFT_PERF, perf);
        if (this.game.scene.fog) {
            if (typeof fogDensity === 'number') this.game.scene.fog.density = fogDensity;
            if (fogColor) this.game.scene.fog.color.set(fogColor);
        }
        if (typeof exposure === 'number') this.game.renderer.toneMappingExposure = exposure;
        if (typeof bloomEnabled === 'boolean' && this.game._bloomPass) this.game._bloomPass.enabled = bloomEnabled;
        if (typeof bloomMixStrength === 'number' && this.game._mixPass?.uniforms?.bloomStrength) this.game._mixPass.uniforms.bloomStrength.value = bloomMixStrength;
        if (typeof godRaysEnabled === 'boolean' && this.game._godRaysPass) this.game._godRaysPass.enabled = godRaysEnabled;
        if (typeof godRaysIntensity === 'number' && this.game._godRaysPass?.godrayCombineUniforms) this.game._godRaysPass.godrayCombineUniforms.fGodRayIntensity.value = godRaysIntensity;
        if (this.game._ambientLightRef) {
            if (typeof ambientIntensity === 'number') this.game._ambientLightRef.intensity = ambientIntensity;
            if (ambientColor) this.game._ambientLightRef.color.set(ambientColor);
        }
        if (this.game._dirLightRef && typeof sunIntensity === 'number') this.game._dirLightRef.intensity = sunIntensity;
        if (this.game._hemiLightRef && typeof hemiIntensity === 'number') this.game._hemiLightRef.intensity = hemiIntensity;

        this.game.applyPerfSettings();
        if (typeof this.gui.controllersRecursive === 'function') this.gui.controllersRecursive().forEach(c => c.updateDisplay());
    }

    saveToStorage() {
        try {
            const data = this.getSettingsFromRuntime();
            localStorage.setItem('riftrunner.settings', JSON.stringify(data));
        } catch (e) { /* ignore */ }
    }

    loadFromStorage(apply = true) {
        try {
            const raw = localStorage.getItem('riftrunner.settings');
            if (!raw) return false;
            const data = JSON.parse(raw);
            if (apply) this.applySettings(data); else return data;
            return true;
        } catch (e) { return false; }
    }

    resetDefaults() {
        localStorage.removeItem('riftrunner.settings');
        this.applyPreset('cinematic');
    }
}
