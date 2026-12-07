// Mô hình vịt tạm dựng từ khối cơ bản — chỉ hiển thị khi models/manifest.json chưa có chi tiết nào.
// Đơn vị: cm, trục Y hướng lên, mặt vịt hướng về +X.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SHELL = '#eeeeea';
const ACCENT = '#ffc83d';
const DARK = '#3a3f4b';
const INK = '#1d1b16';

const rbox = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r);

export function buildPlaceholderDuck() {
  const parts = [
    { name: 'Thân', group: 'Thân & đầu', color: SHELL, geometry: rbox(11, 7.5, 9, 2.2), position: [0, 13, 0] },
    {
      name: 'Đuôi', group: 'Thân & đầu', color: SHELL,
      geometry: new THREE.ConeGeometry(2.2, 4, 24), position: [-6.6, 14.2, 0], rotation: [0, 0, 70],
    },
    { name: 'Cổ', group: 'Thân & đầu', color: DARK, geometry: new THREE.CylinderGeometry(1.4, 1.6, 4, 24), position: [3, 18, 0] },
    { name: 'Đầu', group: 'Thân & đầu', color: SHELL, geometry: rbox(6.5, 5.5, 6, 1.8), position: [3.8, 22.5, 0] },
    { name: 'Mỏ', group: 'Thân & đầu', color: ACCENT, geometry: rbox(4, 1.2, 3.6, 0.5), position: [7.8, 21.6, 0] },
    { name: 'Mắt trái', group: 'Thân & đầu', color: INK, geometry: new THREE.SphereGeometry(0.7, 20, 14), position: [6.9, 23.4, 1.6] },
    { name: 'Mắt phải', group: 'Thân & đầu', color: INK, geometry: new THREE.SphereGeometry(0.7, 20, 14), position: [6.9, 23.4, -1.6] },
  ];

  for (const [side, z] of [['trái', 2.6], ['phải', -2.6]]) {
    const group = `Chân ${side}`;
    parts.push(
      { name: `Servo hông ${side}`, group, color: DARK, geometry: rbox(3.2, 3, 3.2, 0.4), position: [0, 8, z] },
      { name: `Đùi ${side}`, group, color: SHELL, geometry: new THREE.CylinderGeometry(0.9, 0.9, 3, 20), position: [0, 5, z] },
      { name: `Servo gối ${side}`, group, color: DARK, geometry: rbox(2.8, 2.6, 2.8, 0.4), position: [0, 2.3, z] },
      { name: `Bàn chân ${side}`, group, color: ACCENT, geometry: rbox(6, 0.8, 3.6, 0.3), position: [1, 0.4, z] },
    );
  }

  return parts.map((p, index) => ({ ...p, index }));
}
