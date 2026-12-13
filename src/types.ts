export interface SelectionItem {
  role: 'main' | 'backup';
  level?: number;
  backup_order?: number;
  provider_id: string;
  name: string;
  model: string;
  aa_score: number;
  aa_row: number;
  radius?: number;
  asset: string;
  clean_asset?: string;
  fill_open_gaps?: boolean;
  collision_asset?: string;
  decomposition?: 'quick' | 'optimal';
}

export interface AssetSelection {
  main_count: number;
  backup_count: number;
  selection: SelectionItem[];
}

export interface ColliderAsset {
  id: string;
  name: string;
  source: string;
  sha256: string;
  reviewKey: string;
  visual: string;
  debug: string;
  image: { x: number; y: number; width: number; height: number };
  parts: [number, number][][];
  outlines: [number, number][][];
  halfWidth: number;
  vertexCount: number;
  padding: number;
  simplification: number;
  fillOpenGaps?: boolean;
}

export interface LoadedAssets {
  colliders: Map<string, ColliderAsset>;
  images: Map<string, HTMLImageElement>;
}

export interface GameSnapshot {
  score: number;
  best: number;
  currentLevel: number;
  nextLevel: number;
  drops: number;
  gameOver: boolean;
  gameOverReason: string | null;
  rotationMode: boolean;
  highestLevel: number;
  pieceCount: number;
  shakesLeft: number;
  shakeCooldown: number;
  shaking: boolean;
  shakeAvailable: boolean;
  crazyAvailable: boolean;
  crazyUnlocked: boolean;
}
