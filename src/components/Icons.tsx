import {
  Archive,
  File,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Laptop,
  Monitor,
  Music,
  Palette,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { DeviceCategory, FileCategory } from '../core/types';

export function FileCategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: FileCategory;
  className?: string;
}) {
  switch (category) {
    case 'image':
      return <FileImage className={className} />;
    case 'video':
      return <FileVideo className={className} />;
    case 'audio':
      return <Music className={className} />;
    case 'pdf':
      return <FileText className={className} />;
    case 'archive':
      return <Archive className={className} />;
    case 'design':
      return <Palette className={className} />;
    case 'code':
      return <FileCode2 className={className} />;
    case 'document':
      return <FileSpreadsheet className={className} />;
    default:
      return <File className={className} />;
  }
}

export function DeviceCategoryIcon({
  category,
  className = 'w-5 h-5',
}: {
  category: DeviceCategory;
  className?: string;
}) {
  switch (category) {
    case 'mobile':
      return <Smartphone className={className} />;
    case 'tablet':
      return <Tablet className={className} />;
    case 'laptop':
      return <Laptop className={className} />;
    default:
      return <Monitor className={className} />;
  }
}
