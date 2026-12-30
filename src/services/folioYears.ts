import type { FolioConfig, FolioYear } from '../types';

/** Los dos últimos dígitos del año en curso. */
export const currentFolioYear = (): string => String(new Date().getFullYear()).slice(-2);

/**
 * Cambia el año de foliación. El año que se deja pasa al historial. Un año nuevo copia la configuración
 * con los secuenciales en 0; uno que ya está en el historial retoma los suyos para no repetir folios.
 */
export function changeFolioYear(config: FolioConfig, year: string, closedAt = new Date().toISOString()): FolioConfig {
  if (year === config.year) return config;
  const history = config.history ?? [];
  const resumed = history.find((h) => h.year === year);
  const closed: FolioYear = {
    year: config.year,
    countryCode: config.countryCode,
    prefix: config.prefix,
    areaSequences: config.areaSequences,
    typeAreaSequences: config.typeAreaSequences ?? {},
    closedAt,
  };
  return {
    ...config,
    year,
    currentSequence: 0,
    areaSequences: {
      ...Object.fromEntries(Object.keys(config.areaSequences).map((area) => [area, 0])),
      ...resumed?.areaSequences,
    },
    typeAreaSequences: { ...resumed?.typeAreaSequences },
    history: [closed, ...history.filter((h) => h.year !== year && h.year !== config.year)]
      .sort((a, b) => b.year.localeCompare(a.year)),
  };
}

/** Último secuencial de cada tipo y área que emitió folios ese año. */
export function usedSequences(year: FolioYear): Array<{ type: string; area: string; sequence: number }> {
  const am = Object.fromEntries(Object.entries(year.areaSequences).map(([area, seq]) => [`AM::${area}`, seq]));
  return Object.entries({ ...am, ...year.typeAreaSequences })
    .filter(([, sequence]) => sequence > 0)
    .map(([key, sequence]) => ({ type: key.split('::')[0], area: key.split('::')[1], sequence }))
    .sort((a, b) => a.type.localeCompare(b.type) || a.area.localeCompare(b.area));
}
