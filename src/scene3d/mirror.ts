import * as THREE from 'three'

/** 镜头在两帧之间挪了这么远，就算是猛地转过去了 */
const LEAP = 3

/**
 * 水面的倒影哪一帧该重画。画倒影等于把整个场景再画一遍；水面一直在晃，隔一帧更新一次看不出来，省下一半。
 * 跳过的那一帧，贴图和它对应的坐标换算都还是上一帧的，两边对得上，倒影不会错位。
 *
 * 但镜头猛地转过去、窗口变了大小的时候不能省：旧的倒影盖不住新的画面，边上会拉出一道道条纹。
 * 开了“减少动态效果”时画面是静止的，那一帧会一直留在屏幕上
 */
export class MirrorPace {
  private eye = new THREE.Vector3()
  private lens = new THREE.Matrix4()
  private here = new THREE.Vector3()
  private fresh = false

  /** 每画一帧问一次。返回 true 就要重画 */
  due(camera: THREE.Camera): boolean {
    this.here.setFromMatrixPosition(camera.matrixWorld)
    const changed = this.here.distanceTo(this.eye) > LEAP || !this.lens.equals(camera.projectionMatrix)
    this.fresh = !this.fresh || changed
    if (this.fresh) {
      this.eye.copy(this.here)
      this.lens.copy(camera.projectionMatrix)
    }
    return this.fresh
  }
}
