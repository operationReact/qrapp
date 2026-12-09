// Independently animated photorealistic food and gold lid. The cup is part of
// the meal. Physical overlap alone conceals it when the lid is closed.
export default function GoldenComboScene({playing,artwork,onArtworkError}){
 return <div className="bb-combo-cycle" data-cycle-playing={playing} aria-hidden="true">
  <div className="bb-combo-world">
   <div className="bb-combo-contact-shadow"/>
   <div className="bb-motion-custom-art bb-combo-golden-meal" data-artwork-source="bundled">
    <img className="bb-combo-meal-image" src={artwork.meal} alt="" width="446" height="259" loading="eager" decoding="sync" draggable={false} onError={onArtworkError}/>
   </div>
   <div className="bb-combo-golden-lid">
    <img className="bb-combo-lid-image" src={artwork.lid} alt="" width="447" height="282" loading="eager" decoding="sync" draggable={false} onError={onArtworkError}/>
    <span className="bb-combo-lid-interior"/>
   </div>
  </div>
 </div>;
}
