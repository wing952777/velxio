/**
 * Component Registry
 *
 * Singleton service that loads and provides access to component metadata.
 * Loads from components-metadata.json generated at build time.
 */

import { prepareSearchFields, rankBySearch, type PreparedSearchFields } from '../utils/searchMatch';
import { componentSearchKeywords } from '../data/componentSearchKeywords';
import type {
  ComponentMetadata,
  ComponentCategory,
} from '../types/component-metadata';
import { buildYYComponentMetadataList } from '../yystudio/catalog';

export class ComponentRegistry {
  private static instance: ComponentRegistry;
  private metadata: Map<string, ComponentMetadata> = new Map();
  private categories: Map<ComponentCategory, ComponentMetadata[]> = new Map();
  private allComponents: ComponentMetadata[] = [];
  private loaded = false;
  private _loadPromise: Promise<void> | null = null;

  private constructor() {}

  /**
   * Get singleton instance
   */
  static getInstance(): ComponentRegistry {
    if (!ComponentRegistry.instance) {
      ComponentRegistry.instance = new ComponentRegistry();
    }
    return ComponentRegistry.instance;
  }

  /**
   * Load metadata from JSON file
   */
  async load(): Promise<void> {
    if (this.loaded) return;
    if (this._loadPromise) return this._loadPromise;
    this._loadPromise = this._doLoad();
    return this._loadPromise;
  }

  /**
   * Returns the load promise so consumers can await registry readiness
   */
  get loadPromise(): Promise<void> {
    return this._loadPromise ?? this.load();
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  private async _doLoad(): Promise<void> {
    // YYStudio exclusive catalog: expose ONLY YYStudio's 9 official sensor & companion modules.
    this.processMetadata(buildYYComponentMetadataList());
    this.loaded = true;
  }

  /**
   * Process and index metadata
   */
  private processMetadata(components: ComponentMetadata[]): void {
    // Featured (everyday) parts — e.g. breadboards — surface first in the
    // picker. Array.prototype.sort is stable, so the metadata-file order is
    // preserved within the featured and non-featured groups.
    this.allComponents = [...components].sort(
      (a, b) => Number(!!b.featured) - Number(!!a.featured),
    );
    this.metadata.clear();
    this.categories.clear();

    // Index by ID. Iterate the sorted list so the per-category groups keep
    // featured components first too.
    this.allComponents.forEach((component) => {
      this.metadata.set(component.id, component);

      // Group by category
      const categoryComponents = this.categories.get(component.category) || [];
      categoryComponents.push(component);
      this.categories.set(component.category, categoryComponents);
    });
  }

  /**
   * Get all components
   */
  getAllComponents(): ComponentMetadata[] {
    return [...this.allComponents];
  }

  /**
   * Merge additional components into the registry from an external source.
   *
   * Used by private overlays (e.g. the velxio.dev pro overlay) to add
   * premium components after the default `/components-metadata.json` has
   * loaded. Components with an existing `id` are replaced; new ones are
   * appended. Categories and search index are rebuilt.
   */
  mergeComponents(extras: ComponentMetadata[]): void {
    if (!extras || extras.length === 0) return;
    const byId = new Map(this.allComponents.map((c) => [c.id, c]));
    for (const extra of extras) {
      byId.set(extra.id, extra);
    }
    this.processMetadata(Array.from(byId.values()));
    // The overlay merges AFTER its dynamic import lands - notify subscribers so
    // an already-open picker recomputes (ONLINE ad cards vs real components).
    this._version++;
    for (const l of this._changeListeners) l();
  }

  /**
   * Remove previously merged components by id. Counterpart of
   * mergeComponents for sources whose entries can disappear at runtime
   * (e.g. an overlay library the user deletes from). Ids not present are
   * ignored; no-op calls don't bump the version.
   */
  removeComponents(ids: string[]): void {
    if (!ids || ids.length === 0) return;
    const drop = new Set(ids);
    const kept = this.allComponents.filter((c) => !drop.has(c.id));
    if (kept.length === this.allComponents.length) return;
    this.processMetadata(kept);
    this._version++;
    for (const l of this._changeListeners) l();
  }

  private _version = 0;
  private _changeListeners = new Set<() => void>();

  /** Monotonic counter bumped on every mergeComponents() - pair with subscribe
   *  in useSyncExternalStore so late overlay merges re-render consumers. */
  getVersion = (): number => this._version;

  subscribe = (cb: () => void): (() => void) => {
    this._changeListeners.add(cb);
    return () => this._changeListeners.delete(cb);
  };

  /**
   * Get components by category
   */
  getByCategory(category: ComponentCategory): ComponentMetadata[] {
    return this.categories.get(category) || [];
  }

  /**
   * Get component by ID
   */
  getById(id: string): ComponentMetadata | undefined {
    const hit = this.metadata.get(id);
    if (hit) return hit;
    // A part some program saved without a name is a part we do not have. It
    // used to throw here, while drawing, and left the page black.
    if (typeof id !== 'string') return undefined;
    // Brand-prefix fallback: gallery templates and older agent-loaded
    // projects store element tag names ("wokwi-lcd2004") where the registry
    // keys by the bare id ("lcd2004"). Without this, such a component sits
    // in the store, gets saved and wired — but never renders, so the user
    // sees a circuit whose display simply does not exist on screen.
    const bare = id.replace(/^(wokwi|velxio)-/, '');
    return bare !== id ? this.metadata.get(bare) : undefined;
  }

  /**
   * Search components by query, best match first.
   *
   * Every word of the query must land somewhere in the part's name, id,
   * tags, search keywords, category or description; words can be partial
   * ("temp"), misspelled ("potenciometer"), in another language
   * ("temperatura") or spaced differently ("hc sr04"). See utils/searchMatch.
   * A blank query returns the catalogue in browsing order.
   */
  search(query: string): ComponentMetadata[] {
    return rankBySearch(this.allComponents, query, (c) => this.searchFieldsOf(c));
  }

  /** Normalised once per metadata object; mergeComponents() replaces the
   *  objects it touches, so a stale entry can never be served. */
  private _searchFields = new WeakMap<ComponentMetadata, PreparedSearchFields>();

  private searchFieldsOf(component: ComponentMetadata): PreparedSearchFields {
    const hit = this._searchFields.get(component);
    if (hit) return hit;
    const prepared = prepareSearchFields([
      { text: component.name, weight: 3 },
      { text: component.id, weight: 2.5 },
      { text: component.tags.join(' '), weight: 2.5 },
      {
        text: [componentSearchKeywords(component.id), ...(component.keywords ?? [])].join(' '),
        weight: 2,
      },
      {
        text: `${component.category} ${ComponentRegistry.getCategoryDisplayName(component.category)}`,
        weight: 1,
      },
      { text: component.description ?? '', weight: 1 },
    ]);
    this._searchFields.set(component, prepared);
    return prepared;
  }

  /**
   * Get all available categories
   */
  getCategories(): ComponentCategory[] {
    return Array.from(this.categories.keys());
  }

  /**
   * Reload metadata (for hot-reload in dev mode)
   */
  async reload(): Promise<void> {
    this.loaded = false;
    await this.load();
  }

  /**
   * Get component count
   */
  getComponentCount(): number {
    return this.allComponents.length;
  }

  /**
   * Get category display name
   */
  static getCategoryDisplayName(category: ComponentCategory): string {
    const displayNames: Record<ComponentCategory, string> = {
      boards: 'Boards',
      sensors: 'Sensors',
      displays: 'Displays',
      input: 'Input',
      output: 'Output',
      motors: 'Motors',
      communication: 'Communication',
      connectivity: 'Connectivity',
      passive: 'Passive',
      logic: 'Logic Gates',
      analog: 'Analog',
      electromech: 'Electromechanical',
      other: 'Other',
    };
    return displayNames[category] || category;
  }
}

// Auto-load on module import
const registry = ComponentRegistry.getInstance();
registry.load();

export default registry;
