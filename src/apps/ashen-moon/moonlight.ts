import * as THREE from 'three'

// Only the two moving silhouettes need a depth pass. Centre it on the combatants
// so the resolution of the armour and the soft contact edges survives a close-up.
export function moonlight() {
  const size = 768
  const depth = new THREE.DepthTexture(size, size)
  depth.minFilter = depth.magFilter = THREE.LinearFilter
  depth.compareFunction = THREE.LessEqualCompare
  const map = new THREE.WebGLRenderTarget(size, size, { depthTexture: depth })
  const sun = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 48)
  const direction = new THREE.Vector3(.39, .78, -.85).normalize()
  const matrix = new THREE.Matrix4()
  const caster = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false })
  const actors = new THREE.Scene()
  const centre = new THREE.Vector3()
  const uniforms = {
    sunDirection: { value: direction },
    shadowMatrix: { value: matrix },
    shadeMap: { value: depth },
    shadowTexel: { value: 1 / size },
  }

  function setQuality(scale: number) {
    const resolution = scale < .65 ? 384 : scale < .8 ? 512 : size
    map.setSize(resolution,resolution)
    uniforms.shadowTexel.value = 1 / resolution
  }

  function capture(renderer: THREE.WebGLRenderer, a: THREE.Vector3, b: THREE.Vector3) {
    centre.lerpVectors(a, b, .5)
    const extent = 3.5 + .5 * a.distanceTo(b)
    sun.left = sun.bottom = -extent
    sun.top = sun.right = extent
    sun.position.copy(centre).addScaledVector(direction, 23)
    sun.lookAt(centre)
    sun.updateProjectionMatrix()
    sun.updateMatrixWorld()
    matrix.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse)
    actors.overrideMaterial = caster
    renderer.setRenderTarget(map)
    renderer.render(actors, sun)
    renderer.setRenderTarget(null)
    actors.overrideMaterial = null
  }

  return { actors, uniforms, capture, setQuality, dispose() { caster.dispose(); map.dispose() } }
}

export const shadowShader = `
  uniform vec3 sunDirection;
  uniform mat4 shadowMatrix;
  uniform float shadowTexel;
  uniform highp sampler2DShadow shadeMap;
  float visibility(vec3 p, float radius) {
    vec3 uv = (shadowMatrix * vec4(p, 1.)).xyz * .5 + .5;
    if (any(greaterThan(abs(uv.xy - .5), vec2(.497)))) return 1.;
    uv.z -= .00042 + shadowTexel * .2;
    vec3 a = vec3(.87, .50, 0.) * radius * shadowTexel;
    vec3 b = vec3(-a.y, a.x, 0.);
    return .25 * (texture(shadeMap, uv+a) + texture(shadeMap, uv-a)
                + texture(shadeMap, uv+b) + texture(shadeMap, uv-b));
  }`
