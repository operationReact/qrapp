import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Sunrise, Utensils, Sandwich, Soup, CupSoda, Cookie,
  Coffee, IceCreamCone, Croissant, ChefHat, Salad, Pizza, CookingPot, Hamburger,
  GlassWater, Leaf, CakeSlice, Drumstick } from "lucide-react";
import { homeCategoryPresentation } from "@/lib/homeCategoryPresentation";
import "@/styles/home-category-heading.css";

const icons = {
  breakfast: Sunrise, lunch: Utensils, dinner: Utensils, sandwich: Sandwich,
  noodles: Soup, "south-indian": CookingPot, "north-indian": CookingPot, biryani: CookingPot,
  beverage: CupSoda, juice: GlassWater, coffee: Coffee, tea: Coffee, milkshake: CupSoda,
  bakery: Cookie, dessert: CakeSlice, icecream: IceCreamCone, snacks: Croissant,
  "street-food": Drumstick, burger: Hamburger, pizza: Pizza, wraps: Sandwich,
  salad: Salad, healthy: Leaf, meal: Utensils,
};

export default function HomeCategoryHeading({ name, categoryId }) {
  const { title, subtitle, icon, tone } = homeCategoryPresentation(name);
  const Icon = icons[icon] || ChefHat;
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        el.dataset.revealed = "true";
        observer.disconnect();
      }
    }, { threshold: 0.2 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="bb-home-category-header" data-tone={tone} ref={ref}>
      <div className="bb-home-category-emblem" aria-hidden="true"><Icon strokeWidth={1.7} /></div>
      <div className="bb-home-category-copy">
        <h2 className="bb-menu-category-heading">{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {categoryId != null && <Link className="bb-home-category-explore"
        to={`/categories/${categoryId}`} aria-label={`Explore ${title}`}>
        <span>Explore</span><ArrowUpRight aria-hidden="true" strokeWidth={1.8}/>
      </Link>}
    </div>
  );
}
