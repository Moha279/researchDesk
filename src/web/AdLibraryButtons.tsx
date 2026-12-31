import type { AdLibraryLinks } from '../shared/shop.ts';
import { useI18n } from './i18n.tsx';

export function AdLibraryButtons({ links }: { links: AdLibraryLinks }) {
  const { bi } = useI18n();
  return (
    <div className="ad-links">
      <a className="btn" href={links.meta} target="_blank" rel="noreferrer noopener">
        {bi('Meta Ad Library ↗', 'مكتبة إعلانات Meta ↗')}
      </a>
      <a className="btn" href={links.tiktok} target="_blank" rel="noreferrer noopener">
        {bi('TikTok Ad Library ↗', 'مكتبة إعلانات TikTok ↗')}
      </a>
      {links.google && (
        <a className="btn" href={links.google} target="_blank" rel="noreferrer noopener">
          {bi('Google Ads Transparency ↗', 'شفافية إعلانات Google ↗')}
        </a>
      )}
    </div>
  );
}
