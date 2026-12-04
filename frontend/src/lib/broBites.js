// Editorial seed library. References and photo credits travel with every story.
// No external API or account is required to select today's feature.
export const BRO_BITES = [
  {
    id:"idli", category:"Kitchen science", format:"quiz", title:"What makes idlis so fluffy?",
    teaser:"A tiny kitchen secret hiding in your breakfast.",
    image:"https://thumb.wikimedia.org/wikipedia/commons/thumb/1/12/Idly_Chutney_Sambar.jpg/500px-Idly_Chutney_Sambar.jpg",
    imageAlt:"Idlis with chutney and sambar on a banana leaf",
    photoAuthor:"Sarathprabhavu", photoPage:"https://commons.wikimedia.org/wiki/File:Idly_Chutney_Sambar.jpg",
    license:"CC BY 4.0", licenseUrl:"https://creativecommons.org/licenses/by/4.0/",
    options:["Fermentation","Extra salt","Rice colour"], correct:0,
    explanation:"Microorganisms produce carbon dioxide as rice-and-lentil batter ferments. The gas helps leaven the batter before it is steamed.",
    source:"https://pmc.ncbi.nlm.nih.gov/articles/PMC6581174/", sourceLabel:"Applied and Environmental Microbiology"
  },
  {
    id:"chilli", category:"Myth or fact", format:"quiz", title:"Does chilli actually heat your mouth?",
    teaser:"Your senses might be playing a delicious trick.",
    image:"https://thumb.wikimedia.org/wikipedia/commons/thumb/8/89/Red_hot_chilli_peppers.jpg/960px-Red_hot_chilli_peppers.jpg",
    imageAlt:"A pile of fresh red chilli peppers",
    photoAuthor:"© Tomas Castelazo, www.tomascastelazo.com / Wikimedia Commons", photoPage:"https://commons.wikimedia.org/wiki/File:Red_hot_chilli_peppers.jpg",
    license:"CC BY-SA 4.0", licenseUrl:"https://creativecommons.org/licenses/by-sa/4.0/",
    options:["Yes, it must become hotter","No, it activates heat-sensitive receptors"], correct:1,
    explanation:"Capsaicin activates TRPV1, a receptor that also responds to heat. The burning sensation does not require a rise in the food's temperature.",
    source:"https://pubmed.ncbi.nlm.nih.gov/34239123/", sourceLabel:"Nature Structural & Molecular Biology"
  },
  {
    id:"popcorn", category:"Behind the bite", format:"reveal", title:"What makes popcorn pop?",
    teaser:"A tiny pressure cooker hiding inside every kernel.",
    image:"https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2e/Popcorn_(1).jpg/960px-Popcorn_(1).jpg",
    imageAlt:"Two popped corn kernels showing their expanded starch",
    photoAuthor:"Renee Comet / National Cancer Institute", photoPage:"https://commons.wikimedia.org/wiki/File:Popcorn_(1).jpg",
    license:"Public domain", licenseUrl:"https://creativecommons.org/publicdomain/mark/1.0/",
    options:[], correct:null,
    explanation:"Water inside the kernel heats up under pressure. When the outer shell ruptures, the steam helps expand the softened starch into popcorn.",
    source:"https://www.sciencedirect.com/science/article/pii/S0733521083800071", sourceLabel:"Journal of Cereal Science"
  }
];
export function indiaDayIndex(date = new Date(), count = BRO_BITES.length) {
  if (!Number.isInteger(count) || count < 1) return 0;
  // India standard time is UTC+05:30 year-round.
  const day = Math.floor((date.getTime() + 19800000) / 86400000);
  return ((day % count) + count) % count;
}
export function nextStory(index, direction, count = BRO_BITES.length) {
  return count > 0 ? ((index + direction) % count + count) % count : 0;
}
