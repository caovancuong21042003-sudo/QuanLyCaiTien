import type { CalculationResult } from "../domain/calculation-result";
import type { KkvState } from "../domain/types";

export const calculationKey = (
  projectId: string,
  fieldId: string,
  year: number,
  month: number,
  columnId: string,
) => `${projectId}|${fieldId}|${year}|${month}|${columnId}`;
export const calculationScopeKey = (ids?: readonly string[]) =>
  ids === undefined ? "all" : JSON.stringify([...new Set(ids)].sort());

interface CalculationCacheStore {
  cache: WeakMap<KkvState, Map<string, Record<string, CalculationResult>>>;
  remote: WeakSet<KkvState>;
  projectionSource: WeakMap<KkvState, KkvState>;
}

const CACHE_STORE_SYMBOL = Symbol.for("kkv.calculationCacheStore");
const PROJECTION_SOURCE_SYMBOL = Symbol.for("kkv.stateProjectionSource");

function getStore(): CalculationCacheStore {
  const host = globalThis as Record<symbol, CalculationCacheStore | undefined>;
  let store = host[CACHE_STORE_SYMBOL];
  if (!store) {
    store = {
      cache: new WeakMap(),
      remote: new WeakSet(),
      projectionSource: new WeakMap(),
    };
    host[CACHE_STORE_SYMBOL] = store;
  }
  return store;
}

const canonicalState = (state: KkvState): KkvState => {
  const tagged = (state as unknown as Record<symbol, KkvState | undefined>)[
    PROJECTION_SOURCE_SYMBOL
  ];
  return tagged ?? getStore().projectionSource.get(state) ?? state;
};

export function linkStateProjection(source: KkvState, target: KkvState): KkvState {
  if (source !== target) {
    const root = canonicalState(source);
    getStore().projectionSource.set(target, root);
    Object.defineProperty(target, PROJECTION_SOURCE_SYMBOL, {
      value: root,
      enumerable: false,
      configurable: true,
    });
  }
  return target;
}

export const requireServerCalculations = (state: KkvState) => {
  getStore().remote.add(canonicalState(state));
  return state;
};

export const needsServerCalculations = (state: KkvState) =>
  getStore().remote.has(canonicalState(state));

export const serverCalculationsFor = (state: KkvState, ids?: readonly string[]) =>
  getStore().cache.get(canonicalState(state))?.get(calculationScopeKey(ids));

export function attachServerCalculations(
  state: KkvState,
  results: Record<string, CalculationResult>,
  ids?: readonly string[],
) {
  const key = canonicalState(state);
  const { cache } = getStore();
  const scopes = cache.get(key) ?? new Map();
  scopes.set(calculationScopeKey(ids), results);
  cache.set(key, scopes);
}
