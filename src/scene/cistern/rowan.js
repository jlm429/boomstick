import { Matrix4, Quaternion, Vector3 } from 'three';

const vector = (...args) => new Vector3(...args);
const up = vector(0, 1, 0);
const turn = (a, b) =>
  new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());

function frame(forward, top) {
  const x = forward.clone().normalize();
  const z = vector().crossVectors(x, top).normalize();
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(x, z.clone().cross(x), z),
  );
}

// All targets are in Rowan's metre-scale root space. Use bind-relative rotations
// so each segment retains its authored length and roll, including the fingers.
export function makeRig(model) {
  const joints = {};
  model.updateMatrixWorld(true);
  model.traverse((node) => {
    if (node.isSkinnedMesh) {
      node.frustumCulled = false;
      node.castShadow = node.receiveShadow = true;
    }
    if (!node.isBone) return;
    const bind = node.getWorldQuaternion(new Quaternion());
    const origin = node.getWorldPosition(vector());
    joints[node.name] = {
      node,
      bind,
      origin,
      parent: joints[node.parent.name],
      rotation: new Quaternion(),
      point: origin.clone(),
    };
  });
  function position(joint) {
    const p = joint.parent;
    if (p)
      joint.point.subVectors(joint.origin, p.origin).applyQuaternion(p.rotation).add(p.point);
    return joint.point;
  }
  function orient(joint, rotation) {
    position(joint);
    joint.rotation.copy(rotation);
    const local = joint.node.quaternion;
    local.copy(rotation).multiply(joint.bind);
    if (joint.parent) {
      const p = joint.parent;
      local.premultiply(p.rotation.clone().multiply(p.bind).invert());
    }
  }
  function aim(joint, direction) {
    const rest = up.clone().applyQuaternion(joint.bind);
    const natural = rest.applyQuaternion(joint.parent.rotation);
    orient(joint, turn(natural, direction).multiply(joint.parent.rotation));
  }
  function bend(upper, lower, end, target, pole) {
    const axis = target.clone().sub(position(upper));
    const a = upper.origin.distanceTo(lower.origin),
      b = lower.origin.distanceTo(end.origin);
    const d = Math.min(a + b - 0.001, Math.max(Math.abs(a - b) + 0.001, axis.length()));
    axis.normalize();
    const along = (d * d + a * a - b * b) / (2 * d);
    pole.addScaledVector(axis, -axis.dot(pole)).normalize();
    const elbow = axis
      .clone()
      .multiplyScalar(along)
      .addScaledVector(pole, Math.sqrt(a * a - along * along));
    aim(upper, elbow);
    aim(lower, axis.multiplyScalar(d).sub(elbow));
  }

  function limb(side, sign) {
    const joint = (name) => joints[name + side];
    const arm = joint('upperarm'),
      forearm = joint('lowerarm'),
      hand = joint('hand');
    const palmBind = frame(
      joint('middle_01').origin.clone().sub(hand.origin),
      joint('index_01').origin.clone().sub(joint('pinky_01').origin),
    ).invert();
    const digits = ['index', 'middle', 'ring', 'pinky', 'thumb'].map((name) =>
      [1, 2, 3].map((i) => joint(name + '_0' + i)),
    );
    const curls = [
      sign < 0 ? [24, 66, 116] : [74, 116, 166],
      [80, 128, 181],
      [68, 111, 163],
      [36, 78, 126],
    ];
    return {
      foot(target, rotation) {
        bend(joint('thigh'), joint('calf'), joint('foot'), target, vector(sign * 0.34, 0, 1));
        orient(joint('foot'), rotation);
      },
      grip(center, rotation, open, lift) {
        const top = up.clone().applyQuaternion(rotation);
        const forward = vector(-sign * 0.48, 0, 0.88)
          .normalize()
          .applyQuaternion(rotation);
        const across = top.clone().cross(forward).multiplyScalar(-sign);
        const wrist = center
          .clone()
          .addScaledVector(forward, -0.0875)
          .addScaledVector(across, -0.0355);
        aim(joint('clavicle'), vector(sign * 0.17, 0.093 * lift - 0.023, 0.036));
        bend(arm, forearm, hand, wrist, vector(sign * (1 + 0.72 * lift), -0.97, -0.69));
        const palm = frame(forward, top).multiply(palmBind);
        const axis = hand.origin.clone().sub(forearm.origin);
        const aligned = turn(
          axis.clone().applyQuaternion(palm),
          axis.applyQuaternion(forearm.rotation),
        ).multiply(palm);
        orient(joint('twist'), forearm.rotation.clone().slerp(aligned, 0.76));
        orient(hand, palm);
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 3; j++) {
            const angle = ((curls[i][j] * (1 - open) + (7 + j * 9) * open) * Math.PI) / 180;
            const direction = forward
              .clone()
              .multiplyScalar(Math.cos(angle))
              .addScaledVector(across, Math.sin(angle))
              .addScaledVector(top, (1.5 - i) * (0.037 + 0.086 * open));
            aim(digits[i][j], direction);
          }
        }
        aim(
          digits[4][0],
          across
            .clone()
            .multiplyScalar(0.93)
            .addScaledVector(forward, 0.35)
            .addScaledVector(top, 0.21 + 0.53 * open),
        );
        aim(
          digits[4][1],
          across
            .clone()
            .multiplyScalar(0.89)
            .addScaledVector(forward, 0.43)
            .addScaledVector(top, 0.04 + 0.29 * open),
        );
        aim(
          digits[4][2],
          forward
            .clone()
            .addScaledVector(top, -0.62 + 0.72 * open)
            .addScaledVector(across, -0.13),
        );
        // If the elbow reaches full extension, the prop follows the actual hand.
        return center.add(hand.point).sub(wrist);
      },
    };
  }
  return {
    left: limb('_l', 1),
    right: limb('_r', -1),
    spine(hips, chest, gaze) {
      orient(joints.pelvis, hips);
      orient(joints.spine_01, hips.clone().slerp(chest, 0.29));
      orient(joints.spine_02, hips.clone().slerp(chest, 0.64));
      orient(joints.spine_03, chest);
      orient(joints.neck_01, chest.clone().slerp(gaze, 0.38));
      orient(joints.head, gaze);
    },
  };
}
