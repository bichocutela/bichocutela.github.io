import "./OfferImage.css";
import { useProductImage } from '@/hooks/useProductImage';
import { useState } from "react";
import { ImageOff, X } from "lucide-react";
type Props = { images: string[]; name: string; code?: string; barcode?: string };

export default function OfferImage(props: Props) {
  return <OfferImageContent key={JSON.stringify([props.images, props.code, props.barcode, props.name])} {...props} />;
}

function OfferImageContent({images, name, code = "", barcode = ""}: Props) {
  const { node, url, onError } = useProductImage<HTMLButtonElement>(images, code, barcode, name);
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <button
        ref={node}
        className="nrd-offer-image"
        type="button"
        disabled={!url}
        onClick={() => setZoom(true)}
        aria-label={`Ampliar imagem de ${name}`}
      >
        {url ? (
          <img
            key={url}
            src={url}
            alt={name}
            loading="lazy"
            decoding="async"
            onError={onError}
          />
        ) : (
          <span>
            <ImageOff />
            <small>Imagem não disponível</small>
          </span>
        )}
      </button>
      {zoom && url && (
        <div
          className="nrd-image-zoom"
          role="dialog"
          aria-modal="true"
          aria-label={name}
          onClick={() => setZoom(false)}
        >
          <button aria-label="Fechar imagem">
            <X />
          </button>
          <img src={url} alt={name} />
        </div>
      )}
    </>
  );
}
