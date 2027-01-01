import { type VRM, type VRMHumanBoneName, VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { Euler, Group, type Mesh, type Object3D, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { REST_FRAME } from '../clip/rest';
import type { Vec3 } from '../clip/types';
import { createExpression } from './expression';
import { fitArms, type Body } from './fit';
import { ARM_BONES, FINGER_BONES, REQUIRED_BONES, solvePose, type HandBasis, type RestSkeleton } from './retarget';
import type { Figure } from './types';

export const missingBones = (has: (name: string) => boolean): string[] => REQUIRED_BONES.filter(b => !has(b));

/** The next joint along from a bone, or null for a fingertip bone, which has none. */
function nextBone(bone: string): string | null {
  if (bone.endsWith('UpperArm')) return bone.replace('UpperArm', 'LowerArm');
  if (bone.endsWith('LowerArm')) return bone.replace('LowerArm', 'Hand');
  if (bone.endsWith('Metacarpal')) return bone.replace('Metacarpal', 'Proximal');
  if (bone.endsWith('Intermediate')) return bone.replace('Intermediate', 'Distal');
  if (bone.endsWith('ThumbProximal')) return bone.replace('Proximal', 'Distal');
  if (bone.endsWith('Proximal')) return bone.replace('Proximal', 'Intermediate');
  return null;
}

function measureRest(vrm: VRM): RestSkeleton {
  const at = (bone: string) =>
    vrm.humanoid.getNormalizedBoneNode(bone as VRMHumanBoneName)!.getWorldPosition(new Vector3());
  const between = (from: string, to: string) => at(to).sub(at(from)).toArray() as Vec3;
  const dir: Record<string, Vec3> = {};
  let previous: Vec3 = [1, 0, 0];
  // FINGER_BONES lists each finger from its base, so a fingertip follows the bone it copies.
  for (const bone of [...ARM_BONES, ...FINGER_BONES]) {
    const next = nextBone(bone);
    previous = dir[bone] = next ? between(bone, next) : previous;
  }
  const basis = (side: 'left' | 'right'): HandBasis => ({
    forward: between(`${side}Hand`, `${side}MiddleProximal`),
    across: between(`${side}LittleProximal`, `${side}IndexProximal`),
  });
  return { dir, handBasis: { left: basis('left'), right: basis('right') } };
}

/** The avatar has no nose bone; the nose is this far below and in front of the middle of the eyes. */
const EYES_TO_NOSE: Vec3 = [0, -0.035, 0.03];

function measureBody(vrm: VRM): Body {
  const at = (bone: string) =>
    vrm.humanoid.getNormalizedBoneNode(bone as VRMHumanBoneName)?.getWorldPosition(new Vector3());
  const hips = at('hips')!;
  const from = (v: Vector3) => v.clone().sub(hips).toArray() as Vec3;
  const length = (a: string, b: string) => at(a)!.distanceTo(at(b)!);
  const eyes = [at('leftEye'), at('rightEye')];
  const face = eyes[0] && eyes[1]
    ? eyes[0].add(eyes[1]).multiplyScalar(0.5).add(new Vector3(...EYES_TO_NOSE))
    : at('head')!.add(new Vector3(0, 0.05, 0.1));
  return {
    shoulder: { left: from(at('leftUpperArm')!), right: from(at('rightUpperArm')!) },
    nose: from(face),
    upper: length('leftUpperArm', 'leftLowerArm'),
    lower: length('leftLowerArm', 'leftHand'),
    hand: length('leftHand', 'leftMiddleProximal'),
  };
}

/** Parts of the face that are not in the VRM presets, by the names VRoid Studio gives them. Others stay still. */
function findMorphs(scene: Object3D): (name: string, value: number) => void {
  const found = new Map<string, { mesh: Mesh; index: number }[]>();
  scene.traverse(node => {
    const mesh = node as Mesh;
    for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
      const short = name.replace(/^.*Fcl_/, '');
      found.set(short, [...(found.get(short) ?? []), { mesh, index }]);
    }
  });
  return (name, value) => {
    for (const { mesh, index } of found.get(name) ?? []) mesh.morphTargetInfluences![index] = value;
  };
}

export async function loadVrmFigure(url: string): Promise<Figure> {
  const loader = new GLTFLoader();
  loader.register(parser => new VRMLoaderPlugin(parser));
  const vrm = (await loader.loadAsync(url)).userData.vrm as VRM | undefined;
  if (!vrm) throw new Error(`${url} is not a VRM avatar`);
  // VRM 0 models face the other way, which would mirror every rotation worked out below.
  if (vrm.meta.metaVersion !== '1') throw new Error('The avatar must be a VRM 1.0 file');
  const missing = missingBones(b => vrm.humanoid.getNormalizedBoneNode(b as VRMHumanBoneName) !== null);
  if (missing.length) throw new Error(`Avatar is missing bones: ${missing.join(', ')}`);

  const object = new Group();
  object.add(vrm.scene);
  vrm.scene.traverse(node => { node.frustumCulled = false; });
  object.updateMatrixWorld(true);
  const rest = measureRest(vrm);
  const body = measureBody(vrm);
  const hips = vrm.humanoid.getNormalizedBoneNode('hips')!.getWorldPosition(new Vector3());
  vrm.scene.position.sub(hips);

  const expression = createExpression();
  const morph = findMorphs(vrm.scene);
  const bone = (name: VRMHumanBoneName) => vrm.humanoid.getNormalizedBoneNode(name);

  const figure: Figure = {
    object,
    applyFrame(frame) {
      for (const [bone, q] of Object.entries(solvePose(fitArms(frame, body), rest))) {
        vrm.humanoid.getNormalizedBoneNode(bone as VRMHumanBoneName)!.quaternion.set(...q);
      }
      vrm.update(0);
    },
    setFace: expression.set,
    update(dtMs) {
      const x = expression.update(dtMs);
      morph('BRW_Angry', x.browsDown);
      morph('BRW_Surprised', x.browsUp * 1.8);
      morph('EYE_Spread', x.browsUp);
      morph('BRW_Sorrow', x.sad);
      morph('MTH_Sorrow', x.sad * 0.6);
      morph('MTH_Fun', x.smile);
      morph('BRW_Fun', x.smile * 0.5);
      morph('EYE_Close', x.blink);
      // Most of the turn is in the head and the rest in the neck, as with people.
      bone('head')?.quaternion.setFromEuler(new Euler(x.pitch * 0.6, x.yaw * 0.6, 0));
      bone('neck')?.quaternion.setFromEuler(new Euler(x.pitch * 0.4, x.yaw * 0.4, 0));
      bone('chest')?.quaternion.setFromEuler(new Euler(-x.breath, 0, 0));
      vrm.update(dtMs / 1000);
    },
    dispose() { VRMUtils.deepDispose(vrm.scene); },
  };
  figure.applyFrame(REST_FRAME);
  return figure;
}
