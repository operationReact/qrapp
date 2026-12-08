import { useState } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { UserCircleIcon, ShoppingCartSimpleIcon, WalletIcon, MagnifyingGlassIcon, XIcon, CaretDownIcon } from "@phosphor-icons/react";
import { LocationSelector } from "@/components/LocationSelector";
import { useAuth } from "@/context/AuthContext";
import { useCart } from "@/context/CartContext";
import { walletBalanceOptions } from "@/query/options/wallet";

export default function CustomerStorefrontHeader({ search, onSearch, vegFilter, onVegFilterChange, categories, activeCategory }) {
  const [dietOpen,setDietOpen] = useState(false);
  const dietChoices = [["all","All food"],["veg","Veg"],["nonveg","Non-Veg"]];
  const { user, socialIdentity } = useAuth();
  const { cart, openDrawer } = useCart();
  const { data: wallet } = useQuery({ ...walletBalanceOptions, enabled: Boolean(user?.token) });
  const count = cart.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  return (
    <header className="bb-store-header" data-testid="storefront-header">
      <div className="bb-store-header-grid">
        <Link to="/" className="bb-store-brand" aria-label="Bro & Bro home">
          <img src="/bro-logo.png" alt="" width="44" height="44" />
          <span><strong>BRO &amp; BRO</strong><small>Food Court</small></span>
        </Link>
        <div className="bb-store-location"><LocationSelector header /></div>
        <div className="bb-store-tools">
          <label className="bb-store-search">
            <MagnifyingGlassIcon size={19} aria-hidden="true"/>
            <input aria-label="Search menu" placeholder="What are you craving?" value={search} onChange={e=>onSearch(e.target.value)} type="search" />
            {search && <button type="button" aria-label="Clear search" onClick={()=>onSearch("")}><XIcon size={16}/></button>}
          </label>
          <div className="bb-store-diet-compact" role="group" aria-label="Dietary preference">
            <button type="button" role="switch" aria-label={vegFilter==="nonveg"?"Non-Veg only":"Veg only"} aria-checked={vegFilter==="veg"||vegFilter==="nonveg"} data-mode={vegFilter} className="bb-diet-switch" onClick={()=>onVegFilterChange(vegFilter==="all"?"veg":"all")}>
              <span className="bb-diet-switch-label">{vegFilter==="nonveg"?"NON-VEG":"VEG"}</span>
              <span className="bb-diet-track" aria-hidden="true"><span/></span>
            </button>
            <Popover open={dietOpen} onOpenChange={setDietOpen}>
              <PopoverTrigger asChild><button type="button" className="bb-diet-more" aria-label="More dietary options"><CaretDownIcon size={15} weight="bold"/></button></PopoverTrigger>
              <PopoverContent align="end" className="w-44 gap-1 p-2" aria-label="Choose dietary preference">
                {dietChoices.map(([value,label])=><button key={value} type="button" aria-pressed={vegFilter===value} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm aria-pressed:bg-primary/10 aria-pressed:font-semibold" onClick={()=>{onVegFilterChange(value);setDietOpen(false);}}><span className="bb-store-diet-symbol" data-diet={value} aria-hidden="true"><span/></span>{label}</button>)}
              </PopoverContent>
            </Popover>
          </div>
          <div className="bb-store-diet" role="group" aria-label="Dietary preference">
            {dietChoices.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={vegFilter === value} onClick={() => onVegFilterChange(value)}>
                <span className="bb-store-diet-symbol" data-diet={value} aria-hidden="true"><span /></span>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="bb-store-account">
          {user?.token && <Link to="/wallet" className="bb-store-wallet" aria-label="Open wallet"><WalletIcon size={18}/><span>{wallet?.balance != null ? "₹"+Number(wallet.balance).toFixed(0) : "Wallet"}</span></Link>}
          <Link to={user || socialIdentity ? "/profile" : "/login"} search={user || socialIdentity ? {view:"account"} : undefined} className="bb-store-account-link" aria-label={user || socialIdentity ? "Open account" : "Sign in"}><UserCircleIcon size={27}/><span>{user || socialIdentity ? "Account" : "Sign in"}</span></Link>
          <button type="button" className="bb-store-desktop-cart" onClick={openDrawer} aria-label="Open cart"><ShoppingCartSimpleIcon size={19}/> Cart {count>0 && <span>· {count}</span>}</button>
        </div>
      </div>
      <nav className="bb-store-desktop-nav" aria-label="Shop by category">
        <Link to="/" hash="All" className={activeCategory==="All"?"is-active":undefined}>Home</Link>
        {categories.slice(0,5).map(category=><Link key={category.id||category.name} to="/" hash={encodeURIComponent(category.name)} className={activeCategory===category.name?"is-active":undefined}>{category.name}</Link>)}
        <Link to="/essentials">Snacks &amp; More</Link>
        <Link to="/orders">Orders</Link>
      </nav>
    </header>
  );
}
