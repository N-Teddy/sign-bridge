import { missingBones } from './vrm';

test('missingBones lists what the avatar lacks', () => {
  expect(missingBones(() => true)).toEqual([]);
  expect(missingBones(n => n !== 'leftRingDistal')).toEqual(['leftRingDistal']);
});
