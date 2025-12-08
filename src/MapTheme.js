import * as THREE from 'three';

export const MapTheme = {
    colors: {
        ground: 0x001133, // Deep blue ground
        lane: 0x002244,   // Slightly lighter blue lane
        river: 0x003366,  // River
        wall: 0x003399,   // Glassy blue wall base
        blueBase: 0x0088ff,
        redBase: 0xff4400,
        fog: 0x000511,    // Deep blue fog
        sky: 0x000511     // Deep blue sky
    },

    lighting: {
        sunColor: 0xffffff,
        // Tuned defaults per latest cinematic settings
        sunIntensity: 0.48,
        hemiSky: 0x88bbff,
        hemiGround: 0x334433,
        hemiIntensity: 4.3,
        ambientColor: 0x000000,
        ambientIntensity: 0.82
    },

    // Filled in below after we create the gradientMap
    materials: {},

    // Helper to create a 3-step gradient texture for toon shading
    createGradientMap() {
        // 3 pixels, RGB each: [black, mid gray, white]
        const colors = new Uint8Array([
            0, 0, 0,    // dark
            128, 128, 128,  // mid
            255, 255, 255   // light
        ]);

        const texture = new THREE.DataTexture(
            colors,
            3,  // width
            1,  // height
            THREE.RGBFormat
        );
        texture.minFilter = THREE.NearestFilter;
        texture.magFilter = THREE.NearestFilter;
        texture.generateMipmaps = false;
        texture.needsUpdate = true;
        return texture;
    },
    // Helper to create a procedural Tech/Grid texture
    createTechTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 256;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');

        // Dark background
        ctx.fillStyle = '#111111';
        ctx.fillRect(0, 0, 512, 512);

        // Grid lines
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 2;
        const step = 32;

        for (let i = 0; i <= 256; i += step) {
            ctx.beginPath();
            ctx.moveTo(i, 0);
            ctx.lineTo(i, 512);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(0, i);
            ctx.lineTo(512, i);
            ctx.stroke();
        }

        // Random tech panels
        ctx.fillStyle = '#222222';
        for (let i = 0; i < 16; i++) {
            const x = Math.floor(Math.random() * 8) * 32;
            const y = Math.floor(Math.random() * 8) * 32;
            const w = Math.floor(Math.random() * 2 + 1) * 32;
            const h = Math.floor(Math.random() * 2 + 1) * 32;
            ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(4, 4);
        texture.generateMipmaps = false;
        texture.minFilter = THREE.LinearFilter;
        texture.magFilter = THREE.LinearFilter;
        return texture;
    }
};

// Create gradient and materials once:
const gradientMap = MapTheme.createGradientMap();
const techTexture = MapTheme.createTechTexture();

// Base materials (Updated to Standard for Neon/Glass look)
MapTheme.materials.ground = new THREE.MeshStandardMaterial({
    color: MapTheme.colors.ground,
    map: techTexture,
    bumpMap: techTexture,
    bumpScale: 0.5,
    roughness: 0.8,
    metalness: 0.2,
    transparent: true,
    opacity: 0.95
});

MapTheme.materials.lane = new THREE.MeshStandardMaterial({
    color: MapTheme.colors.lane,
    map: techTexture,
    bumpMap: techTexture,
    bumpScale: 0.2,
    roughness: 0.2, // Glossy to reflect RectAreaLights
    metalness: 0.6
});

MapTheme.materials.wall = new THREE.MeshStandardMaterial({
    color: MapTheme.colors.wall,
    map: techTexture,
    bumpMap: techTexture,
    bumpScale: 1.0,
    roughness: 0.3,
    metalness: 0.5,
    flatShading: false // Smooth for texture
});

MapTheme.materials.blueBase = new THREE.MeshToonMaterial({
    color: MapTheme.colors.blueBase,
    gradientMap
});

MapTheme.materials.redBase = new THREE.MeshToonMaterial({
    color: MapTheme.colors.redBase,
    gradientMap
});

// River: Void Rift (Dark, Reflective, Glowing edges?)
MapTheme.materials.river = new THREE.MeshStandardMaterial({
    color: 0x000000,
    roughness: 0.1,
    metalness: 0.8, // High reflection
    emissive: 0x001133,
    emissiveIntensity: 0.2
});
