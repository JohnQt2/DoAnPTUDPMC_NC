/**
 * Bộ kiểm định nét viết chữ Hán (SVG 0..1024 TianZiGe space).
 * Đảm bảo người học phải đặt bút đúng ô mẫu, đi sát đường nét mẫu, đúng chiều bút thuận
 * và kéo hết chiều dài nét (full nét như hình mẫu) trước khi ghi nhận hoàn thành từng nét.
 */

export interface StrokePoint {
  x: number;
  y: number;
}

export type StrokeRejectReason =
  | 'OUT_OF_BOX'
  | 'TOO_SHORT'
  | 'TOO_LONG'
  | 'WRONG_START'
  | 'WRONG_DIRECTION'
  | 'OFF_PATH'
  | 'NOT_REACHED_END';

export interface StrokeValidationResult {
  valid: boolean;
  reason?: StrokeRejectReason;
  message?: string;
  coverageRatio: number;
  avgDistance: number;
}

// Khung ô mẫu Điền Tự Cách trong viewBox 0..1024 (rect x=84..940, nới nhẹ 44px cho nét vươn ra biên)
const WRITING_BOX_MIN = 40;
const WRITING_BOX_MAX = 984;
const SAMPLE_POINTS = 24;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function pointDistance(a: StrokePoint, b: StrokePoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function polylineLength(pts: StrokePoint[]): number {
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += pointDistance(pts[i - 1], pts[i]);
  }
  return total;
}

/**
 * Làm mượt nhẹ rung tay từ chuột/cảm ứng (giữ nguyên điểm đầu & điểm cuối) trước khi đo chiều dài nét.
 */
function smoothPolyline(pts: StrokePoint[]): StrokePoint[] {
  if (pts.length <= 2) return pts;
  const out: StrokePoint[] = [{ ...pts[0] }];
  for (let i = 1; i < pts.length - 1; i++) {
    out.push({
      x: (pts[i - 1].x + pts[i].x * 2 + pts[i + 1].x) / 4,
      y: (pts[i - 1].y + pts[i].y * 2 + pts[i + 1].y) / 4,
    });
  }
  out.push({ ...pts[pts.length - 1] });
  return out;
}

/**
 * Chuyển đổi mảng tọa độ median của MakeMeAHanzi ([x, y_raw]) sang hệ tọa độ SVG 0..1024 (y_svg = 900 - y_raw).
 */
export function medianToSvgPoints(median: number[][] | undefined): StrokePoint[] {
  if (!Array.isArray(median) || median.length === 0) return [];
  return median
    .filter((pair) => Array.isArray(pair) && pair.length >= 2)
    .map(([x, y]) => ({ x, y: 900 - y }));
}

/**
 * Lấy mẫu `count` điểm cách đều dọc theo chiều dài đường polyline.
 */
export function resamplePolyline(pts: StrokePoint[], count = SAMPLE_POINTS): StrokePoint[] {
  if (pts.length === 0) return [];
  if (pts.length === 1) return Array.from({ length: count }, () => ({ ...pts[0] }));

  const totalLen = polylineLength(pts);
  if (totalLen < 1e-4) {
    return Array.from({ length: count }, () => ({ ...pts[0] }));
  }

  const step = totalLen / (count - 1);
  const resampled: StrokePoint[] = [{ ...pts[0] }];
  let accumulated = 0;
  let segStart = { ...pts[0] };

  for (let i = 1; i < pts.length && resampled.length < count; i++) {
    const segEnd = pts[i];
    let segLen = pointDistance(segStart, segEnd);

    while (accumulated + segLen >= step && resampled.length < count) {
      const remain = step - accumulated;
      const t = segLen > 1e-6 ? remain / segLen : 0;
      const nx = segStart.x + (segEnd.x - segStart.x) * t;
      const ny = segStart.y + (segEnd.y - segStart.y) * t;
      const nextPt = { x: nx, y: ny };
      resampled.push(nextPt);
      segStart = nextPt;
      segLen = pointDistance(segStart, segEnd);
      accumulated = 0;
    }

    accumulated += segLen;
    segStart = { ...segEnd };
  }

  while (resampled.length < count) {
    resampled.push({ ...pts[pts.length - 1] });
  }

  return resampled;
}

function minDistanceToPolyline(pt: StrokePoint, poly: StrokePoint[]): number {
  if (poly.length === 0) return Infinity;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const d = pointDistance(pt, poly[i]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Trích xuất các điểm mẫu dọc theo 1 SVG path fallback (viewBox 0..100, transform translate(112,112) scale(8))
 * để dùng chung đúng thuật toán chấm nét ngay cả khi offline.
 */
export function sampleFallbackSvgPathTo1024(pathD: string, count = SAMPLE_POINTS): StrokePoint[] {
  if (typeof document === 'undefined' || !pathD) return [];
  try {
    const svgNs = 'http://www.w3.org/2000/svg';
    const pathEl = document.createElementNS(svgNs, 'path');
    pathEl.setAttribute('d', pathD);
    const total = pathEl.getTotalLength();
    if (!Number.isFinite(total) || total <= 0) return [];

    const pts: StrokePoint[] = [];
    for (let i = 0; i < count; i++) {
      const pt = pathEl.getPointAtLength((total * i) / (count - 1));
      pts.push({
        x: pt.x * 8 + 112,
        y: pt.y * 8 + 112,
      });
    }
    return pts;
  } catch {
    return [];
  }
}

/**
 * Kiểm tra xem 1 nét vẽ của người dùng có khớp đúng vị trí ô mẫu, đúng hướng bút thuận
 * và đủ chiều dài (full nét) so với nét mẫu số `strokeNumber` hay không.
 */
export function validateUserStroke(
  userRawPoints: StrokePoint[],
  targetRawPoints: StrokePoint[],
  strokeNumber: number
): StrokeValidationResult {
  if (userRawPoints.length < 2) {
    return {
      valid: false,
      reason: 'TOO_SHORT',
      message: `Nét vẽ quá ngắn — hãy tô trọn nét mẫu số ${strokeNumber}.`,
      coverageRatio: 0,
      avgDistance: Infinity,
    };
  }

  // 1. Kiểm tra nét vẽ có nằm trong khung ô mẫu Điền Tự Cách hay không
  const insideCount = userRawPoints.filter(
    (p) =>
      p.x >= WRITING_BOX_MIN &&
      p.x <= WRITING_BOX_MAX &&
      p.y >= WRITING_BOX_MIN &&
      p.y <= WRITING_BOX_MAX
  ).length;
  if (insideCount / userRawPoints.length < 0.75) {
    return {
      valid: false,
      reason: 'OUT_OF_BOX',
      message: `Hãy viết gọn bên trong khung ô mẫu theo nét số ${strokeNumber}.`,
      coverageRatio: 0,
      avgDistance: Infinity,
    };
  }

  // Nếu không có tọa độ nét mẫu (trường hợp cực hiếm offline chữ ngoài bộ mẫu), chỉ yêu cầu nét đủ dài trong ô
  if (targetRawPoints.length < 2) {
    const uLen = polylineLength(userRawPoints);
    if (uLen < 45) {
      return {
        valid: false,
        reason: 'TOO_SHORT',
        message: `Nét vẽ quá ngắn — hãy viết rõ và đủ dài nét số ${strokeNumber}.`,
        coverageRatio: 0,
        avgDistance: 0,
      };
    }
    return { valid: true, coverageRatio: 1, avgDistance: 0 };
  }

  const smoothedUser = smoothPolyline(smoothPolyline(userRawPoints));
  const userLen = polylineLength(smoothedUser);
  const targetLen = polylineLength(targetRawPoints);
  const isDotStroke = targetLen < 120;

  const userPts = resamplePolyline(smoothedUser, SAMPLE_POINTS);
  const targetPts = resamplePolyline(targetRawPoints, SAMPLE_POINTS);

  const userStart = userPts[0];
  const userEnd = userPts[userPts.length - 1];
  const targetStart = targetPts[0];
  const targetEnd = targetPts[targetPts.length - 1];

  // Khoảng cách trung bình xuôi chiều vs ngược chiều (bắt chính xác lỗi viết ngược trên cả nét cong/gấp khúc)
  let forwardSum = 0;
  let reverseSum = 0;
  for (let i = 0; i < SAMPLE_POINTS; i++) {
    forwardSum += pointDistance(userPts[i], targetPts[i]);
    reverseSum += pointDistance(userPts[i], targetPts[SAMPLE_POINTS - 1 - i]);
  }
  const avgForwardDist = forwardSum / SAMPLE_POINTS;
  const avgReverseDist = reverseSum / SAMPLE_POINTS;

  // Tỉ lệ điểm nét mẫu được người dùng tô phủ sát (corridor tolerance)
  const corridorTol = isDotStroke ? 155 : clamp(targetLen * 0.28, 125, 165);
  let coveredTargetCount = 0;
  for (let i = 0; i < SAMPLE_POINTS; i++) {
    if (minDistanceToPolyline(targetPts[i], userPts) <= corridorTol) {
      coveredTargetCount++;
    }
  }
  const coverageRatio = coveredTargetCount / SAMPLE_POINTS;

  // Tỉ lệ điểm người dùng vẽ nằm sát nét mẫu (chống vẽ vòng vèo ra ngoài)
  let onTrackUserCount = 0;
  for (let i = 0; i < SAMPLE_POINTS; i++) {
    if (minDistanceToPolyline(userPts[i], targetPts) <= corridorTol) {
      onTrackUserCount++;
    }
  }
  const onTrackRatio = onTrackUserCount / SAMPLE_POINTS;

  const startDist = pointDistance(userStart, targetStart);
  const endDist = pointDistance(userEnd, targetEnd);
  const maxStartDist = isDotStroke ? 155 : clamp(targetLen * 0.38, 125, 185);
  const maxEndDist = isDotStroke ? 165 : clamp(targetLen * 0.4, 130, 195);

  // 2. Kiểm tra chiều viết ngược (nếu đường ngược gần hơn hẳn đường xuôi)
  const targetChordLen = pointDistance(targetStart, targetEnd);
  const userChordLen = pointDistance(userStart, userEnd);
  let dirCos = 1;
  if (targetChordLen >= 45 && userChordLen >= 20) {
    const tx = (targetEnd.x - targetStart.x) / targetChordLen;
    const ty = (targetEnd.y - targetStart.y) / targetChordLen;
    const ux = (userEnd.x - userStart.x) / userChordLen;
    const uy = (userEnd.y - userStart.y) / userChordLen;
    dirCos = tx * ux + ty * uy;
  }

  if (
    !isDotStroke &&
    ((avgReverseDist < avgForwardDist * 0.8 && avgReverseDist < 185) ||
      (targetChordLen >= 80 && dirCos < -0.25 && startDist > maxStartDist))
  ) {
    return {
      valid: false,
      reason: 'WRONG_DIRECTION',
      message: `Viết ngược chiều — hãy bắt đầu từ số ${strokeNumber} và kéo theo hướng mũi tên mẫu.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 3. Kiểm tra điểm bắt đầu có đặt đúng vào đầu nét mẫu không
  if (startDist > maxStartDist) {
    return {
      valid: false,
      reason: 'WRONG_START',
      message: `Hãy đặt bút đúng vào vòng tròn số ${strokeNumber} trên ô mẫu.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 4. Kiểm tra độ dài tối thiểu (phải kéo đủ dài, không được chấm ngắn nửa chừng)
  const minRequiredLen = isDotStroke
    ? Math.max(18, targetLen * 0.42)
    : Math.max(48, targetLen * 0.62);
  if (userLen < minRequiredLen) {
    return {
      valid: false,
      reason: 'TOO_SHORT',
      message: `Nét vẽ chưa đủ dài — hãy tô hết trọn nét mẫu số ${strokeNumber}.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 5. Kiểm tra không vẽ quá dài / vẽ thừa ra ngoài nét mẫu
  const maxAllowedLen = isDotStroke
    ? Math.max(230, targetLen * 2.6)
    : Math.max(280, targetLen * 1.75);
  if (userLen > maxAllowedLen) {
    return {
      valid: false,
      reason: 'TOO_LONG',
      message: `Nét vẽ vượt quá khung mẫu — hãy dừng đúng cuối nét số ${strokeNumber}.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 6. Kiểm tra độ bám sát đường nét mẫu (không được vẽ lệch khỏi nét mẫu)
  if (onTrackRatio < 0.75) {
    return {
      valid: false,
      reason: 'OFF_PATH',
      message: `Nét vẽ bị lệch khỏi hình mẫu — hãy tô sát theo đường nét đỏ số ${strokeNumber}.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 7. Kiểm tra đã tô hết full nét đến điểm cuối chưa
  const minCoverage = isDotStroke ? 0.68 : 0.78;
  if (endDist > maxEndDist || coverageRatio < minCoverage) {
    return {
      valid: false,
      reason: 'NOT_REACHED_END',
      message: `Chưa tô hết nét — hãy kéo kín đến hết điểm cuối của nét mẫu số ${strokeNumber}.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  // 8. Kiểm tra hình dáng tổng thể (độ lệch trung bình dọc nét)
  const maxAvgDist = isDotStroke ? 150 : clamp(targetLen * 0.32, 130, 165);
  if (avgForwardDist > maxAvgDist) {
    return {
      valid: false,
      reason: 'OFF_PATH',
      message: `Dáng nét chưa khớp hình mẫu — hãy tô đều dọc theo đường nét đỏ số ${strokeNumber}.`,
      coverageRatio,
      avgDistance: avgForwardDist,
    };
  }

  return {
    valid: true,
    coverageRatio,
    avgDistance: avgForwardDist,
  };
}

/**
 * Tính tọa độ & góc xoay mũi tên chỉ hướng ở cuối nét mẫu (hệ tọa độ SVG 0..1024).
 */
export function getStrokeEndArrow(pts: StrokePoint[]): {
  x: number;
  y: number;
  angleDeg: number;
} | null {
  if (pts.length < 2) return null;
  const end = pts[pts.length - 1];
  // Tìm điểm cách điểm cuối ít nhất 18px để tính hướng tiếp tuyến ổn định
  let prev = pts[pts.length - 2];
  for (let i = pts.length - 2; i >= 0; i--) {
    if (pointDistance(pts[i], end) >= 18) {
      prev = pts[i];
      break;
    }
  }
  const dx = end.x - prev.x;
  const dy = end.y - prev.y;
  if (Math.hypot(dx, dy) < 2) return null;
  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  return { x: end.x, y: end.y, angleDeg };
}
