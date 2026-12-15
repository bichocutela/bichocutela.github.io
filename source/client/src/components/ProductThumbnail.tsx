import { useProductImage } from "@/hooks/useProductImage";
type Props = { code: string; barcode?: string; name: string; imageUrl?: string | null };

export default function ProductThumbnail(props: Props) {
  return <ThumbnailImage key={JSON.stringify([props.code, props.barcode, props.name, props.imageUrl])} {...props} />;
}

function ThumbnailImage({code, barcode = "", name, imageUrl}: Props) {
  const { node, url, onError } = useProductImage<HTMLSpanElement>(imageUrl ? [imageUrl] : [], code, barcode, name);
  return (
    <span className="nrd-product-photo-thumbnail" ref={node}>
      {url ? <img key={url} src={url} alt="" loading="lazy" decoding="async" onError={onError} /> : name.slice(0, 1).toUpperCase()}
    </span>
  );
}
