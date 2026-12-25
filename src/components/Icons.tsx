import React from 'react';
import type { BuildingType } from '../game/config';

interface IconProps {
  className?: string;
}

/** ゴールド（小判・金貨） */
export const GoldIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="ゴールド">
    <ellipse cx="12" cy="12" rx="7.5" ry="9.5" fill="#d99f26" stroke="#5c3d08" strokeWidth="1.6" />
    <ellipse cx="12" cy="12" rx="5.2" ry="7" fill="#f5cb5c" />
    <rect x="9.6" y="9.6" width="4.8" height="4.8" rx="0.6" fill="#9c6a0e" />
    <path d="M8.5 7.5h7M8.5 16.5h7" stroke="#b97d14" strokeWidth="1.2" strokeLinecap="round" />
  </svg>
);

/** 食糧（米俵） */
export const RiceBaleIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="食糧">
    <rect x="3.5" y="6.5" width="17" height="11" rx="4.5" fill="#d6b468" stroke="#594218" strokeWidth="1.6" />
    <ellipse cx="6.2" cy="12" rx="2" ry="4.4" fill="#b89448" stroke="#594218" strokeWidth="1.1" />
    <ellipse cx="17.8" cy="12" rx="2" ry="4.4" fill="#b89448" stroke="#594218" strokeWidth="1.1" />
    <path d="M10 6.8v10.4M14 6.8v10.4" stroke="#8c5f23" strokeWidth="2" />
    <path d="M4.2 12h15.6" stroke="#a67c33" strokeWidth="1" strokeDasharray="2 1.5" />
  </svg>
);

/** 木（木材） */
export const WoodIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="木">
    <rect x="4" y="11" width="16" height="5.5" rx="2" fill="#8b5a2b" stroke="#3c230e" strokeWidth="1.5" />
    <rect x="6" y="6.5" width="13" height="5.5" rx="2" fill="#a8703b" stroke="#3c230e" strokeWidth="1.5" />
    <circle cx="6.2" cy="13.75" r="2" fill="#d7ad7a" stroke="#3c230e" strokeWidth="1.1" />
    <circle cx="8" cy="9.25" r="2" fill="#e0ba8a" stroke="#3c230e" strokeWidth="1.1" />
  </svg>
);

/** 石（石材） */
export const StoneIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="石">
    <polygon points="4,16 6.5,8.5 14,7 19.5,11 18,17.5 8,18.5" fill="#9a9ca0" stroke="#34363a" strokeWidth="1.5" />
    <polygon points="6.5,8.5 14,7 13,12.5 5.5,13" fill="#c2c5ca" />
    <polygon points="13,12.5 19.5,11 18,17.5 12,16.5" fill="#77797d" />
  </svg>
);

/** 人口アイコン */
export const PopulationIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="人口">
    <circle cx="9" cy="8.5" r="3" fill="#e6dcc6" stroke="#3d352a" strokeWidth="1.4" />
    <path d="M4.2 18.5c0-3 2.1-5.2 4.8-5.2s4.8 2.2 4.8 5.2" fill="#6b93ab" stroke="#283c48" strokeWidth="1.4" />
    <circle cx="15.8" cy="9.5" r="2.4" fill="#d8cdb4" stroke="#3d352a" strokeWidth="1.3" />
    <path d="M13 18.2c.2-2.4 1.6-4.1 3.7-4.1 2 0 3.5 1.7 3.7 4.1" fill="#89a870" stroke="#2d3f22" strokeWidth="1.3" />
  </svg>
);

/** 兵力アイコン（兜と槍） */
export const SoldierIcon: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-label="兵力">
    <path d="M18.5 3.5v17" stroke="#6c4d2e" strokeWidth="1.8" strokeLinecap="round" />
    <polygon points="18.5,2 20.3,6 16.7,6" fill="#d9dfe6" stroke="#2d333b" strokeWidth="1" />
    <path d="M4 13.5c0-3.8 2.9-6.6 6.5-6.6s6.5 2.8 6.5 6.6H4z" fill="#3a3f47" stroke="#181b20" strokeWidth="1.4" />
    <path d="M3 13.5h15" stroke="#eab308" strokeWidth="2.2" strokeLinecap="round" />
    <path d="M10.5 7L7.5 4.2M10.5 7l3-2.8" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
    <rect x="6.5" y="13.5" width="8" height="4.8" rx="1" fill="#e8c49e" stroke="#3d2c1c" strokeWidth="1.2" />
  </svg>
);

/** 建物ミニアイコン */
export const BuildingGlyph: React.FC<{ type: BuildingType; className?: string }> = ({
  type,
  className = 'w-8 h-8',
}) => {
  switch (type) {
    case 'capital':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="23" width="24" height="5" fill="#7d7b74" stroke="#2a2926" strokeWidth="1.5" />
          <rect x="8" y="16" width="16" height="7" fill="#f0ece0" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="10" y="16" width="2.2" height="7" fill="#b83324" />
          <rect x="19.8" y="16" width="2.2" height="7" fill="#b83324" />
          <path d="M4 16l4-5h16l4 5H4z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <rect x="11" y="7" width="10" height="4.5" fill="#f0ece0" stroke="#2a2926" strokeWidth="1.2" />
          <path d="M8 8l4-4h8l4 4H8z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <rect x="15" y="2" width="2" height="2.5" fill="#eab308" />
        </svg>
      );
    case 'office':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="22" width="24" height="5" fill="#7d7b74" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="6" y="13" width="20" height="9" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="9" y="15" width="4" height="7" fill="#5c4026" />
          <rect x="17" y="15" width="5" height="4" fill="#d4af6a" stroke="#4d3524" strokeWidth="1" />
          <path d="M3 13.5L8 7.5h16l5 6H3z" fill="#2c4459" stroke="#182734" strokeWidth="1.4" />
          <rect x="14.5" y="4" width="3" height="3.5" fill="#eab308" />
        </svg>
      );
    case 'market':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="21" width="26" height="6" fill="#9c8a6c" stroke="#3d3326" strokeWidth="1.3" />
          <rect x="4" y="14" width="7" height="7" fill="#f0ece0" stroke="#3a2f22" strokeWidth="1.1" />
          <path d="M3 14l1.5-4h6L12 14H3z" fill="#c24936" stroke="#4d1c15" strokeWidth="1.1" />
          <rect x="12.5" y="14" width="7" height="7" fill="#f0ece0" stroke="#3a2f22" strokeWidth="1.1" />
          <path d="M11.5 14l1.5-4h6l1.5 4h-9z" fill="#2c6f8a" stroke="#153542" strokeWidth="1.1" />
          <rect x="21" y="14" width="7" height="7" fill="#f0ece0" stroke="#3a2f22" strokeWidth="1.1" />
          <path d="M20 14l1.5-4h6L29 14h-9z" fill="#d4a02c" stroke="#59400e" strokeWidth="1.1" />
          <circle cx="16" cy="24" r="1.8" fill="#d6b468" stroke="#594218" strokeWidth="0.9" />
        </svg>
      );
    case 'farm':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="16" width="16" height="11" rx="1" fill="#4c857d" stroke="#2b453e" strokeWidth="1.4" />
          <path d="M5 19h12M5 22h12M5 25h12" stroke="#8ab84e" strokeWidth="1.8" strokeLinecap="round" />
          <rect x="18" y="13" width="10" height="10" fill="#f0ece0" stroke="#2d261c" strokeWidth="1.4" />
          <path d="M15.5 14l4-5.5h7l4 5.5H15.5z" fill="#c7a455" stroke="#594218" strokeWidth="1.4" />
        </svg>
      );
    case 'lumber':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="13" width="13" height="11" fill="#9c6e3f" stroke="#3c230e" strokeWidth="1.4" />
          <path d="M2.5 13.5L10.5 7l8 6.5h-16z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <rect x="16" y="20" width="12" height="4.5" rx="2" fill="#8b5a2b" stroke="#3c230e" strokeWidth="1.3" />
          <rect x="17" y="16" width="10" height="4.5" rx="2" fill="#a8703b" stroke="#3c230e" strokeWidth="1.3" />
        </svg>
      );
    case 'quarry':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <polygon points="3,25 7,12 16,9 22,16 20,25" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.4" />
          <polygon points="7,12 16,9 14,17 5,18" fill="#a8a69e" />
          <path d="M22 25V9h-7" stroke="#5c4026" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 9v5" stroke="#c7a455" strokeWidth="1.4" />
          <rect x="20" y="20" width="8" height="6" fill="#9a9890" stroke="#2e2d2a" strokeWidth="1.3" />
        </svg>
      );
    case 'barracks':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="17" width="26" height="10" fill="#a08866" stroke="#3c2d1e" strokeWidth="1.4" />
          <rect x="6" y="10" width="20" height="8" fill="#f0ece0" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="9" y="10" width="2" height="8" fill="#b83324" />
          <rect x="21" y="10" width="2" height="8" fill="#b83324" />
          <path d="M3 10.5L8 5.5h16l5 5H3z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <path d="M12 24l4-4 4 4" stroke="#eab308" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'house':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="6" y="23" width="20" height="3.5" fill="#7d7b74" stroke="#2a2926" strokeWidth="1.3" />
          <rect x="8" y="14" width="16" height="9" fill="#f0ece0" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="11" y="17.5" width="4" height="5.5" fill="#b83324" />
          <rect x="18" y="16.5" width="3.5" height="3.2" fill="#f5cb5c" stroke="#4d3524" strokeWidth="1" />
          <path d="M4.5 14.5L10 8.5h12l5.5 6h-23z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
        </svg>
      );
    case 'warehouse':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="23" width="24" height="4" fill="#7d7b74" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="6" y="12" width="20" height="11" fill="#f0ece0" stroke="#2a2926" strokeWidth="1.5" />
          <rect x="6" y="19" width="20" height="4" fill="#66645e" />
          <rect x="12" y="14.5" width="8" height="8.5" fill="#2c3038" stroke="#eab308" strokeWidth="1.2" />
          <path d="M3.5 12.5L8.5 6.5h15l5 6h-25z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
        </svg>
      );
    case 'road':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="10" width="24" height="12" rx="1" fill="#b49a74" stroke="#4a3c2a" strokeWidth="1.5" />
          <path d="M4 11.5h24M4 20.5h24" stroke="#7d7567" strokeWidth="2.2" />
          <rect x="7" y="14" width="5" height="4" rx="0.6" fill="#c9b492" stroke="#856f50" strokeWidth="0.8" />
          <rect x="14" y="13.5" width="5" height="4.5" rx="0.6" fill="#cbb694" stroke="#856f50" strokeWidth="0.8" />
          <rect x="20.5" y="14.5" width="4.5" height="3.8" rx="0.6" fill="#c5af8b" stroke="#856f50" strokeWidth="0.8" />
        </svg>
      );
    case 'bridge':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="2" y="19" width="28" height="9" fill="#3e7ba3" />
          <path d="M2 22c3-1.5 6-1.5 9 0s6 1.5 9 0 6-1.5 9 0" stroke="#79b8df" strokeWidth="1.2" />
          <rect x="6" y="16" width="3.5" height="8" fill="#5c4632" stroke="#2d2116" strokeWidth="1" />
          <rect x="22.5" y="16" width="3.5" height="8" fill="#5c4632" stroke="#2d2116" strokeWidth="1" />
          <rect x="3" y="13.5" width="26" height="4.2" fill="#9c6c3b" stroke="#3c230e" strokeWidth="1.3" />
          <path d="M4 9.5h24M6 9.5v4M12 9.5v4M20 9.5v4M26 9.5v4" stroke="#6e4722" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'wall':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="10" width="26" height="17" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.5" />
          <path d="M3 15.5h26M3 21h26M11 10v5.5M21 10v5.5M7 15.5V21M16 15.5V21M25 15.5V21" stroke="#4f4d47" strokeWidth="1.3" />
          <rect x="3" y="7" width="6" height="3.5" fill="#9a9890" stroke="#2e2d2a" strokeWidth="1.2" />
          <rect x="13" y="7" width="6" height="3.5" fill="#9a9890" stroke="#2e2d2a" strokeWidth="1.2" />
          <rect x="23" y="7" width="6" height="3.5" fill="#9a9890" stroke="#2e2d2a" strokeWidth="1.2" />
        </svg>
      );
    case 'gate_small':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="7" width="7" height="20" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.4" />
          <rect x="22" y="7" width="7" height="20" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.4" />
          <rect x="10" y="9" width="12" height="18" fill="#5c4026" stroke="#2b1c10" strokeWidth="1.4" />
          <path d="M10 15h12M10 21h12M16 9v18" stroke="#3c2817" strokeWidth="1.2" />
          <rect x="2" y="5" width="28" height="4" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
        </svg>
      );
    case 'gate_large':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="1.5" y="7" width="5.5" height="20" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.3" />
          <rect x="25" y="7" width="5.5" height="20" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.3" />
          <rect x="7" y="10" width="9" height="17" fill="#6b4829" stroke="#2b1c10" strokeWidth="1.3" />
          <rect x="16" y="10" width="9" height="17" fill="#5c3d22" stroke="#2b1c10" strokeWidth="1.3" />
          <circle cx="14.5" cy="18.5" r="1.2" fill="#eab308" />
          <circle cx="17.5" cy="18.5" r="1.2" fill="#eab308" />
          <rect x="1" y="5" width="30" height="4.5" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
        </svg>
      );
    case 'watchtower':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="6" y="17" width="20" height="11" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.4" />
          <rect x="7" y="10" width="18" height="7" fill="#9c6c3b" stroke="#3c230e" strokeWidth="1.3" />
          <path d="M5 10.5L10 5h12l5 5.5H5z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <rect x="13.5" y="12" width="5" height="5" fill="#2b2620" />
        </svg>
      );
    case 'ballista':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="6" y="17" width="20" height="11" fill="#7d7b74" stroke="#2e2d2a" strokeWidth="1.4" />
          <path d="M7 11c5-3 13-3 18 0" stroke="#5c4026" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M16 5v12" stroke="#9aa6b5" strokeWidth="2.4" strokeLinecap="round" />
          <polygon points="16,3 19,8 13,8" fill="#eab308" stroke="#423209" strokeWidth="1" />
        </svg>
      );
    case 'fishery':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="2" y="19" width="28" height="9" fill="#2e7599" />
          <rect x="4" y="11" width="11" height="10" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.3" />
          <path d="M2.5 11.5L9.5 6.5l7 5h-14z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <rect x="14" y="18" width="15" height="3.2" fill="#9c6c3b" stroke="#3c230e" strokeWidth="1.1" />
          <path d="M20 25c2-1.5 5-1.5 7 0-2 1.5-5 1.5-7 0z" fill="#f5cb5c" />
        </svg>
      );
    case 'well':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="8" y="17" width="16" height="10" rx="2" fill="#8b8a83" stroke="#2e2d2a" strokeWidth="1.4" />
          <path d="M10 17V9h12v8" stroke="#5c4026" strokeWidth="2" />
          <path d="M7 9l9-4 9 4H7z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <rect x="14" y="11" width="4" height="4" fill="#38bdf8" />
        </svg>
      );
    case 'teahouse':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="5" y="14" width="16" height="12" fill="#b4844c" stroke="#3c230e" strokeWidth="1.3" />
          <path d="M3 14l4-5h12l4 5H3z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <rect x="18" y="19" width="10" height="6" fill="#c2362a" stroke="#4d140f" strokeWidth="1.2" />
          <path d="M20 14h8l-4-4-4 4z" fill="#e04f3e" stroke="#4d140f" strokeWidth="1.1" />
        </svg>
      );
    case 'shrine':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <path d="M5 10h22M7 14h18" stroke="#b82c1f" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M10 10v17M22 10v17" stroke="#b82c1f" strokeWidth="2.8" strokeLinecap="round" />
          <rect x="12" y="17" width="8" height="10" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.1" />
          <circle cx="16" cy="10" r="1.8" fill="#eab308" />
        </svg>
      );
    case 'plaza':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="3" y="8" width="26" height="17" rx="2" fill="#b5afa0" stroke="#4f4d47" strokeWidth="1.4" />
          <path d="M16 8v17M3 16.5h26" stroke="#7d7b74" strokeWidth="2" />
          <circle cx="16" cy="16.5" r="3" fill="#f5cb5c" stroke="#5c4026" strokeWidth="1.2" />
        </svg>
      );
    case 'merchant_house':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="5" y="13" width="22" height="14" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.4" />
          <rect x="7" y="18" width="18" height="3.5" fill="#b83324" />
          <path d="M3 13l5-5h16l5 5H3z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <circle cx="16" cy="24" r="2" fill="#eab308" />
        </svg>
      );
    case 'inn':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="4" y="16" width="24" height="11" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.3" />
          <rect x="7" y="9" width="18" height="7" fill="#efe9d8" stroke="#2a2926" strokeWidth="1.3" />
          <path d="M3 16.5L7 12h18l4 4.5H3z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <path d="M5 9.5L9 5h14l4 4.5H5z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.3" />
          <rect x="13" y="20" width="6" height="7" fill="#5c4026" />
          <rect x="9" y="11" width="4" height="3" fill="#ffd27d" />
          <rect x="19" y="11" width="4" height="3" fill="#ffd27d" />
        </svg>
      );
    case 'palisade':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <path d="M6 26V9l2.5-3 2.5 3v17M13.5 26V8l2.5-3 2.5 3v18M21 26V9l2.5-3 2.5 3v17" fill="#9c6c3b" stroke="#3c230e" strokeWidth="1.3" />
          <rect x="4" y="15" width="24" height="3" fill="#6b4829" stroke="#2b1c10" strokeWidth="1" />
        </svg>
      );
    case 'guard_post':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <rect x="6" y="13" width="20" height="14" fill="#9c6c3b" stroke="#3c230e" strokeWidth="1.4" />
          <path d="M4 13.5L9 7.5h14l5 6H4z" fill="#3a4552" stroke="#1d242c" strokeWidth="1.4" />
          <rect x="10" y="18" width="5" height="9" fill="#4a311a" />
          <rect x="18" y="17" width="4" height="4" fill="#ffd27d" stroke="#4a311a" strokeWidth="1" />
        </svg>
      );
    case 'bonfire':
      return (
        <svg viewBox="0 0 32 32" className={className} fill="none">
          <ellipse cx="16" cy="24" rx="10" ry="3.5" fill="#6b6861" stroke="#2e2d2a" strokeWidth="1.3" />
          <path d="M16 5c4 5 6 9 6 13a6 6 0 11-12 0c0-4 2-8 6-13z" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.2" />
          <path d="M16 11c2.5 3 3.5 5.5 3.5 8a3.5 3.5 0 11-7 0c0-2.5 1-5 3.5-8z" fill="#fbbf24" />
        </svg>
      );
  }
};
