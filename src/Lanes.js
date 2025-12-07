import * as THREE from 'three';

export const LANES = ['top', 'mid', 'bot'];

// Path Definitions (0.75x scale, offset spawns)
// Blue Base: (-165, 165)
// Red Base: (165, -165)

const BLUE_PATHS = {
  top: [
    new THREE.Vector3(-155, 0, 165), // Spawn (Offset X)
    new THREE.Vector3(-150, 0, 150), // Exit Base
    new THREE.Vector3(-165, 0, -165), // Top Left Corner
    new THREE.Vector3(165, 0, -165)   // Red Base
  ],
  mid: [
    new THREE.Vector3(-160, 0, 160), // Spawn (Offset Diagonal)
    new THREE.Vector3(-150, 0, 150), // Exit Base
    new THREE.Vector3(0, 0, 0),      // Center
    new THREE.Vector3(165, 0, -165)  // Red Base
  ],
  bot: [
    new THREE.Vector3(-165, 0, 155), // Spawn (Offset Z)
    new THREE.Vector3(-150, 0, 150), // Exit Base
    new THREE.Vector3(165, 0, 165),  // Bot Right Corner
    new THREE.Vector3(165, 0, -165)  // Red Base
  ]
};

const RED_PATHS = {
  top: [
    new THREE.Vector3(155, 0, -165), // Spawn
    new THREE.Vector3(150, 0, -150), // Exit Base
    new THREE.Vector3(-165, 0, -165), // Top Left Corner
    new THREE.Vector3(-165, 0, 165)   // Blue Base
  ],
  mid: [
    new THREE.Vector3(160, 0, -160), // Spawn
    new THREE.Vector3(150, 0, -150), // Exit Base
    new THREE.Vector3(0, 0, 0),      // Center
    new THREE.Vector3(-165, 0, 165)  // Blue Base
  ],
  bot: [
    new THREE.Vector3(165, 0, -155), // Spawn
    new THREE.Vector3(150, 0, -150), // Exit Base
    new THREE.Vector3(165, 0, 165),  // Bot Right Corner
    new THREE.Vector3(-165, 0, 165)  // Blue Base
  ]
};

export function getLanePath(team, lane) {
  if (team === 'blue') {
    return BLUE_PATHS[lane] || [];
  } else {
    return RED_PATHS[lane] || [];
  }
}

export function getLaneSpawnPoint(team, lane) {
  const path = getLanePath(team, lane);
  return path.length > 0 ? path[0].clone() : new THREE.Vector3();
}
