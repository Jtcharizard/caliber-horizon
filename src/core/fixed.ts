/** Aritmética de ponto fixo inteiro. 1 unidade de mundo = FIX_SCALE unidades fixas. */
export const FIX_SCALE = 1024;

function buildSinTable(): Int32Array {
  const table = new Int32Array(1801);
  for (let i = 0; i <= 1800; i++) {
    table[i] = Math.round(Math.sin(((i / 10) * Math.PI) / 180) * FIX_SCALE);
  }
  table[0] = 0;
  table[900] = FIX_SCALE;
  table[1800] = 0;
  return table;
}

/** Tabela de seno para ângulos em décimos de grau (0..1800). Evita Math.sin na simulação. */
const SIN_TABLE = buildSinTable();

/** Seno de um ângulo em décimos de grau, em ponto fixo (FIX_SCALE = 1). */
export function sinDeci(angleDeci: number): number {
  const a = (((Math.floor(angleDeci) % 3600) + 3600) % 3600);
  if (a <= 900) return SIN_TABLE[a]!;
  if (a <= 1800) return SIN_TABLE[1800 - a]!;
  if (a <= 2700) return -SIN_TABLE[a - 1800]!;
  return -SIN_TABLE[3600 - a]!;
}

/** Cosseno de um ângulo em décimos de grau, em ponto fixo. */
export function cosDeci(angleDeci: number): number {
  return sinDeci(angleDeci + 900);
}

export function clampInt(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Multiplicação em ponto fixo com divisão inteira arredondada. */
export function mulDiv(a: number, b: number, d: number): number {
  return Math.round((a * b) / d);
}
