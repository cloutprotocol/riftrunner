import * as THREE from 'three';

export const MapTheme = {
    colors: {
        ground: 0x1a1a1a,
        lane: 0x2a2a2a,
        river: 0x0a1a2a,
        wall: 0x151515,
        blueBase: 0x001133,
        redBase: 0x330505,
        fog: 0x080c12,
        sky: 0x080c12
    },

    lighting: {
        sunColor: 0xffffff,
        sunIntensity: 1.5,
        hemiSky: 0x88bbff,
        hemiGround: 0x334433,
        hemiIntensity: 0.8,
        ambientColor: 0x404040,
        ambientIntensity: 0.5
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
    }
};

// Create gradient and materials once:
const gradientMap = MapTheme.createGradientMap();

// Base toon materials
MapTheme.materials.ground = new THREE.MeshToonMaterial({
    color: MapTheme.colors.ground,
    gradientMap
});

MapTheme.materials.lane = new THREE.MeshToonMaterial({
    color: MapTheme.colors.lane,
    gradientMap
});

MapTheme.materials.wall = new THREE.MeshToonMaterial({
    color: 0x333333, // Lighter grey
    emissive: 0x111111, // Slight self-illumination
    gradientMap
});

MapTheme.materials.blueBase = new THREE.MeshToonMaterial({
    color: MapTheme.colors.blueBase,
    gradientMap
});

MapTheme.materials.redBase = new THREE.MeshToonMaterial({
    color: MapTheme.colors.redBase,
    gradientMap
});

// River: more PBR-ish but still stylized
MapTheme.materials.river = new THREE.MeshStandardMaterial({
    color: MapTheme.colors.river,
    roughness: 0.2,
    metalness: 0.1
});
