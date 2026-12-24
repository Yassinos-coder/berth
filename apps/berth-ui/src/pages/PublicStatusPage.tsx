import { useParams } from 'react-router-dom';
import { PublicStatus } from '@/features/status/PublicStatus';
import { statusService } from '@/services/statusService';

export function PublicStatusPage() {
  const { slug = '' } = useParams();
  return <PublicStatus queryKey={['public-status', slug]} load={() => statusService.forSlug(slug)} />;
}
