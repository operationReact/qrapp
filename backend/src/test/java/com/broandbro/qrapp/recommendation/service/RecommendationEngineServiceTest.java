package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.addon.repository.MenuItemAddonGroupRepository;
import com.broandbro.qrapp.classification.service.ClassificationService;
import com.broandbro.qrapp.entity.*;
import com.broandbro.qrapp.recommendation.dto.RecommendationDtos.CartRecommendationRequest;
import com.broandbro.qrapp.recommendation.entity.RecommendationRule;
import com.broandbro.qrapp.recommendation.entity.AutoSuggestion;
import com.broandbro.qrapp.recommendation.enums.PairingRole;
import com.broandbro.qrapp.recommendation.enums.TriggerType;
import com.broandbro.qrapp.recommendation.repository.AutoSuggestionRepository;
import com.broandbro.qrapp.repository.*;
import com.broandbro.qrapp.service.InventoryService;
import com.broandbro.qrapp.enums.StockStatus;
import com.broandbro.qrapp.enums.ProductType;
import org.springframework.data.domain.Pageable;
import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RecommendationEngineServiceTest {
    final RecommendationRuleService rules = mock(RecommendationRuleService.class);
    final AutoSuggestionRepository auto = mock(AutoSuggestionRepository.class);
    final MenuRepository menu = mock(MenuRepository.class);
    final MenuItemSellingPriceHistoryRepository prices = mock(MenuItemSellingPriceHistoryRepository.class);
    final ClassificationService classification = mock(ClassificationService.class);
    final InventoryService inventory = mock(InventoryService.class);
    final MenuItemAddonGroupRepository addons = mock(MenuItemAddonGroupRepository.class);
    final AppSettingRepository settingRepo = mock(AppSettingRepository.class);
    final RecommendationPolicyService policies = new RecommendationPolicyService(settingRepo);
    final AppSettingRepository blockSettings=mock(AppSettingRepository.class);
    final RecommendationPairBlockService pairBlocks=new RecommendationPairBlockService(blockSettings,menu);
    final AppSettingRepository familySettings=mock(AppSettingRepository.class);
    final ProductFamilyService families=new ProductFamilyService(familySettings,menu);
    final AppSettingRepository relationshipSettings=mock(AppSettingRepository.class);
    final FamilyRelationshipService relationships=new FamilyRelationshipService(relationshipSettings);
    final RecommendationEngineService engine = new RecommendationEngineService(rules,pairBlocks,auto,menu,prices,classification,inventory,addons,policies,families,relationships);

    MenuItem item(long id,String name,String category,long location) {
        var i = new MenuItem(); i.setId(id); i.setName(name); i.setAvailable(true);
        i.setIsVeg(true); i.setLocation(Location.builder().id(location).build());
        var c = new Category(); c.setId(100L+id); c.setName(category); i.setCategory(c); return i;
    }
    MenuItemSellingPriceHistory price(MenuItem item,int amount) {
        return MenuItemSellingPriceHistory.builder().menuItem(item).sellingPrice(BigDecimal.valueOf(amount)).build();
    }
    CartRecommendationRequest req(long... ids) {
        var r = new CartRecommendationRequest(); r.setItemIds(Arrays.stream(ids).boxed().toList());
        r.setLocationId(1L); r.setCartTotal(BigDecimal.valueOf(200)); r.setMaxResults(10); return r;
    }
    void setup(MenuItem main, MenuItem... targets) {
        when(menu.findByIdInAndLocationId(List.of(main.getId()),1L)).thenReturn(List.of(main));
        when(classification.getItemClassificationBatch(anyList(),eq(1L))).thenReturn(Map.of());
        when(addons.findMenuItemIdsWithActiveAddons(1L)).thenReturn(List.of());
        var p = new ArrayList<MenuItemSellingPriceHistory>(); p.add(price(main,200));
        var available = new HashMap<Long,InventoryService.MenuItemAvailability>();
        for(var target: targets) {p.add(price(target,25));available.put(target.getId(),new InventoryService.MenuItemAvailability(true,StockStatus.UNLIMITED));}
        when(prices.findActivePricesForItems(anyList(),any())).thenAnswer(inv -> {
            List<Long> ids=inv.getArgument(0);return p.stream().filter(x->ids.contains(x.getMenuItem().getId())).toList();});
        when(inventory.getAvailability(anyList())).thenReturn(available);
    }
    RecommendationRule rule(MenuItem source, MenuItem target, long id, PairingRole role) {
        return RecommendationRule.builder().id(id).triggerItem(source).targetItem(target)
                .triggerType(TriggerType.ITEM_IN_CART).mealRole(role).priority(1).rewardValue(BigDecimal.TEN).build();
    }
    @Test void twoCombosSuppressAllUpselling() {
        var a=item(1,"Combo Meal","Meals",1);var b=item(2,"Evening Snack Combo","Snacks",1);
        when(menu.findByIdInAndLocationId(List.of(1L,2L),1L)).thenReturn(List.of(a,b));
        var result=suggest(req(1,2));
        assertEquals("COMBO_BASKET",result.getResolvedBy());assertTrue(result.getSuggestions().isEmpty());
        verifyNoInteractions(rules, auto, prices);
    }
    @Test void mixedLocationBasketFailsClosed() {
        when(menu.findByIdInAndLocationId(List.of(1L,2L),1L)).thenReturn(List.of(item(1,"Biryani","Mains",1)));
        assertEquals("INVALID_BASKET",suggest(req(1,2)).getResolvedBy());
    }
    @Test void manualMealRulesNowReachCartWithoutUnsupportedDiscounts() {
        var main=item(1,"Biryani","Mains",1);var drink=item(2,"Lassi","Drinks",1);var side=item(3,"Raita","Sides",1);
        var dessert=item(4,"Ice cream","Desserts",1);setup(main,drink,side,dessert);
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,drink,10,PairingRole.DRINK),rule(main,side,11,PairingRole.SIDE),rule(main,dessert,12,PairingRole.DESSERT)));
        var result=suggest(req(1));
        assertEquals(2,result.getSuggestions().size());
        assertEquals(List.of(2L,3L),result.getSuggestions().stream().map(s->s.getItemId()).toList());
        result.getSuggestions().forEach(s->{assertEquals(1L,s.getSourceItemId());assertNull(s.getDiscountLabel());assertNull(s.getDiscountAmount());});
    }
    @Test void filtersUnavailableCrossLocationNonVegAndCustomizableTargets() {
        var main=item(1,"Biryani","Mains",1);var stock=item(2,"Lassi","Drinks",1);
        var foreign=item(3,"Other side","Sides",2);var nonVeg=item(4,"Chicken","Sides",1);nonVeg.setIsVeg(false);
        var hidden=item(5,"Hidden","Sides",1);hidden.setIsHidden(true);
        var custom=item(6,"Custom tea","Drinks",1);setup(main,stock,foreign,nonVeg,hidden,custom);
        when(addons.findMenuItemIdsWithActiveAddons(1L)).thenReturn(List.of(6L));
        when(inventory.getAvailability(anyList())).thenReturn(Map.of());
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,stock,10,PairingRole.DRINK),rule(main,foreign,11,PairingRole.SIDE),rule(main,nonVeg,12,PairingRole.SIDE),rule(main,hidden,13,PairingRole.SIDE),rule(main,custom,14,PairingRole.DRINK)));
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
    }
    @Test void combinedSpendLimitAndDuplicateRoleAreEnforced() {
        var main=item(1,"Tea","Drinks",1);var snack=item(2,"Samosa","Snacks",1);
        var snack2=item(3,"Biscuit","Snacks",1);var dessert=item(4,"Sweet","Desserts",1);setup(main,snack,snack2,dessert);
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,snack,1,PairingRole.SIDE),rule(main,snack2,2,PairingRole.SIDE),rule(main,dessert,3,PairingRole.DESSERT)));
        var req=req(1);req.setCartTotal(BigDecimal.valueOf(100));
        assertEquals(1,suggest(req).getSuggestions().size());
    }
    @Test void popularityWithoutPairingDoesNotProduceSuggestions() {
        var main=item(1,"Tea","Drinks",1);setup(main);
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
    }
    @Test void approvedLearnedPairIsRankedAndRetainsTrueSource() {
        var main=item(1,"Tea","Drinks",1);var snack=item(2,"Samosa","Snacks",1);setup(main,snack);
        when(auto.findAcceptedByItemIds(List.of(1L))).thenReturn(List.of(AutoSuggestion.builder().itemA(main).itemB(snack).confidence(new BigDecimal("0.65")).coCount(12).build()));
        var suggestion=suggest(req(1)).getSuggestions().get(0);
        assertEquals("AUTO",suggestion.getSource());assertEquals(1L,suggestion.getSourceItemId());assertEquals(2L,suggestion.getItemId());
    }

    void familyCatalogue(MenuItem... items) {
        when(menu.findVisibleByLocationAndProductType(eq(1L),eq(ProductType.PREPARED_FOOD),any(Pageable.class))).thenReturn(List.of(items));
    }
    @Test void familyPairingsWorkWithoutManualRulesOrSalesHistory() {
        var main=item(1,"Chicken Biryani","Mains",1);var raita=item(2,"Raita","Sides",1);
        var drink=item(3,"Lemon Soda","Drinks",1);var unrelated=item(4,"Onion Rings","Snacks",1);
        setup(main,raita,drink,unrelated);familyCatalogue(main,raita,drink,unrelated);
        var result=suggest(req(1));
        assertEquals(List.of(2L,3L),result.getSuggestions().stream().map(s->s.getItemId()).toList());
        result.getSuggestions().forEach(s->{assertEquals("FAMILY",s.getSource());assertEquals("BIRYANI",s.getSourceFamily());assertNotNull(s.getReason());});
    }
    @Test void knownFamilyPairingDoesNotOverrideRejectedPair() {
        var main=item(1,"Biryani","Mains",1);var raita=item(2,"Raita","Sides",1);
        setup(main,raita);familyCatalogue(raita);
        when(auto.findRejectedByItemIds(List.of(1L),1L)).thenReturn(List.of(AutoSuggestion.builder().itemA(main).itemB(raita).build()));
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
    }
    @Test void affordableTeaBasketGetsOneNaturalSnack() {
        var tea=item(1,"Masala Tea","Drinks",1);var snack=item(2,"Samosa","Snacks",1);
        var biscuit=item(3,"Biscuits","Bakery",1);setup(tea,snack,biscuit);familyCatalogue(snack,biscuit);
        when(prices.findActivePricesForItems(eq(List.of(1L)),any())).thenReturn(List.of(price(tea,15)));
        var request=req(1);request.setCartTotal(BigDecimal.valueOf(15));
        var results=suggest(request).getSuggestions();
        assertEquals(1,results.size());assertEquals(2L,results.get(0).getItemId());assertEquals("FAMILY",results.get(0).getSource());
    }
    @Test void completeMealAndDuplicateBeverageAreNotUpsold() {
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        var drink=item(3,"Lemon Soda","Drinks",1);var dessert=item(4,"Ice Cream","Desserts",1);
        var otherDrink=item(5,"Lassi","Drinks",1);setup(main,side,drink,dessert,otherDrink);
        when(menu.findByIdInAndLocationId(List.of(1L,2L,3L),1L)).thenReturn(List.of(main,side,drink));
        familyCatalogue(main,side,drink,dessert,otherDrink);
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,dessert,1,PairingRole.DESSERT)));
        assertTrue(suggest(req(1,2,3)).getSuggestions().isEmpty());
    }
    @Test void unknownNameDoesNotInventFoodRelationship() {
        var main=item(1,"Mystery Special","Specials",1);var snack=item(2,"Samosa","Snacks",1);
        setup(main,snack);familyCatalogue(snack);
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
        assertEquals(FoodRelationshipPolicy.Family.UNKNOWN,FoodRelationshipPolicy.family(item(3,"Tea with Samosa","Snacks",1)));
    }

    void setMode(long location,RecommendationPolicyService.Mode mode) {
        var setting=new AppSetting();setting.setValue(mode.name());
        when(settingRepo.findById("recommendation_policy_"+location)).thenReturn(Optional.of(setting));
    }
    @Test void disabledLocationDoesNotServeOrComputeAnySuggestions() {
        var main=item(1,"Biryani","Mains",1);
        when(menu.findByIdInAndLocationId(List.of(1L),1L)).thenReturn(List.of(main));
        setMode(1,RecommendationPolicyService.Mode.OFF);
        assertEquals("RECOMMENDATIONS_DISABLED",suggest(req(1)).getResolvedBy());
        verifyNoInteractions(rules,auto,prices,classification,inventory,addons);
    }
    @Test void gentleModeLimitsToOneAndPreservesLocationDefaults() {
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);var drink=item(3,"Lemon Soda","Drinks",1);
        setup(main,side,drink);familyCatalogue(side,drink);
        setMode(2,RecommendationPolicyService.Mode.OFF);
        assertEquals(2,suggest(req(1)).getSuggestions().size());
        setMode(1,RecommendationPolicyService.Mode.GENTLE);
        assertEquals(1,suggest(req(1)).getSuggestions().size());
        var request=req(1);request.setCartTotal(BigDecimal.valueOf(100));
        assertTrue(suggest(request).getSuggestions().isEmpty());
    }
    @Test void gentleSmallBasketCapIsLowerThanBalanced() {
        var tea=item(1,"Masala Tea","Drinks",1);var snack=item(2,"Samosa","Snacks",1);
        setup(tea,snack);familyCatalogue(snack);
        when(prices.findActivePricesForItems(eq(List.of(1L)),any())).thenReturn(List.of(price(tea,15)));
        var request=req(1);request.setCartTotal(BigDecimal.valueOf(15));
        assertEquals(1,suggest(request).getSuggestions().size());
        setMode(1,RecommendationPolicyService.Mode.GENTLE);
        assertTrue(suggest(request).getSuggestions().isEmpty());
    }
    @Test void storedPolicyPersistsOnlyItsLocationAndMalformedValueFailsClosed() {
        assertEquals(RecommendationPolicyService.Mode.BALANCED,policies.mode(1L));
        assertEquals(RecommendationPolicyService.Mode.GENTLE,policies.set(1L,RecommendationPolicyService.Mode.GENTLE).mode());
        verify(settingRepo).save(argThat(s->"recommendation_policy_1".equals(s.getKey())&&"GENTLE".equals(s.getValue())));
        var malformed=new AppSetting();malformed.setValue("garbage");
        when(settingRepo.findById("recommendation_policy_1")).thenReturn(Optional.of(malformed));
        assertEquals(RecommendationPolicyService.Mode.OFF,policies.mode(1L));
        assertEquals(RecommendationPolicyService.Mode.BALANCED,policies.mode(2L));
    }

    @Test void locationAdminCannotChangeAnotherLocationsPolicy() {
        var policyService=mock(RecommendationPolicyService.class);
        var locationRepo=mock(LocationRepository.class);
        var access=mock(com.broandbro.qrapp.service.LocationAccessService.class);
        var users=mock(com.broandbro.qrapp.service.UserService.class);
        var auth=mock(org.springframework.security.core.Authentication.class);
        var user=mock(User.class);
        when(auth.getName()).thenReturn("fixture-admin");
        when(users.findByPhone("fixture-admin")).thenReturn(Optional.of(user));
        when(locationRepo.findById(2L)).thenReturn(Optional.of(Location.builder().id(2L).active(true).build()));
        doThrow(new org.springframework.security.access.AccessDeniedException("denied")).when(access).requireLocationAccess(user,2L);
        var controller=new com.broandbro.qrapp.recommendation.controller.RecommendationPolicyAdminController(policyService,locationRepo,access,users);
        assertThrows(org.springframework.security.access.AccessDeniedException.class,()->controller.get(2L,auth));
        assertThrows(org.springframework.security.access.AccessDeniedException.class,()->controller.set(2L,
            new com.broandbro.qrapp.recommendation.controller.RecommendationPolicyAdminController.UpdatePolicy(RecommendationPolicyService.Mode.OFF),auth));
        assertThrows(org.springframework.security.access.AccessDeniedException.class,()->controller.setEnabled(2L,
            new com.broandbro.qrapp.recommendation.controller.RecommendationPolicyAdminController.UpdateEnabled(false),auth));
        verifyNoInteractions(policyService);
    }
    @Test void explicitPairBlockSuppressesSemanticAndManualCandidates() {
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        setup(main,side);familyCatalogue(side);
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,side,10,PairingRole.SIDE)));
        assertFalse(suggest(req(1)).getSuggestions().isEmpty());
        var block=new AppSetting();block.setKey("recommendation_pair_block_1_1_2");block.setValue("true");
        when(blockSettings.findByKeyStartingWith("recommendation_pair_block_1_")).thenReturn(List.of(block));
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
        assertTrue(pairBlocks.blockedTargets(2L,List.of(1L)).isEmpty());
        assertTrue(pairBlocks.blockedTargets(1L,List.of(2L)).isEmpty());
    }
    @Test void pairBlockRequiresBothItemsAtSelectedLocationAndCanBeRemoved() {
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        when(menu.findByIdAndLocationId(1L,1L)).thenReturn(Optional.of(main));
        when(menu.findByIdAndLocationId(2L,1L)).thenReturn(Optional.of(side));
        assertThrows(IllegalArgumentException.class,()->pairBlocks.block(1L,1L,3L));
        assertThrows(IllegalArgumentException.class,()->pairBlocks.block(1L,1L,1L));
        assertEquals("Raita",pairBlocks.block(1L,1L,2L).targetName());
        verify(blockSettings).save(argThat(s->"recommendation_pair_block_1_1_2".equals(s.getKey())));
        var setting=new AppSetting();setting.setKey("recommendation_pair_block_1_1_2");
        when(blockSettings.findById(setting.getKey())).thenReturn(Optional.of(setting));
        pairBlocks.unblock(1L,1L,2L);
        verify(blockSettings).delete(setting);
    }

    @Test void masterSwitchRetainsPreferenceAndModeChangesCannotEnableIt() {
        Map<String,AppSetting> saved=new HashMap<>();
        when(settingRepo.findById(anyString())).thenAnswer(i->Optional.ofNullable(saved.get(i.getArgument(0,String.class))));
        when(settingRepo.save(any(AppSetting.class))).thenAnswer(i->{AppSetting s=i.getArgument(0);saved.put(s.getKey(),s);return s;});
        assertTrue(policies.get(1L).enabled());
        policies.set(1L,RecommendationPolicyService.Mode.GENTLE);
        var disabled=policies.setEnabled(1L,false);
        assertFalse(disabled.enabled());
        assertEquals(RecommendationPolicyService.Mode.OFF,disabled.mode());
        assertEquals(RecommendationPolicyService.Mode.GENTLE,disabled.preferredMode());
        assertEquals("OFF:GENTLE",saved.get("recommendation_policy_1").getValue());
        assertFalse(policies.set(1L,RecommendationPolicyService.Mode.BALANCED).enabled());
        assertTrue(policies.get(2L).enabled());
        var enabled=policies.setEnabled(1L,true);
        assertTrue(enabled.enabled());
        assertEquals(RecommendationPolicyService.Mode.BALANCED,enabled.mode());
        assertEquals("BALANCED",saved.get("recommendation_policy_1").getValue());
        policies.set(1L,RecommendationPolicyService.Mode.GENTLE);
        policies.setEnabled(1L,false);
        assertEquals(RecommendationPolicyService.Mode.GENTLE,policies.setEnabled(1L,true).mode());
    }
    @Test void encodedDisabledModeStopsAllRecommendationSources() {
        var main=item(1,"Biryani","Mains",1);
        when(menu.findByIdInAndLocationId(List.of(1L),1L)).thenReturn(List.of(main));
        var setting=new AppSetting();setting.setValue("OFF:GENTLE");
        when(settingRepo.findById("recommendation_policy_1")).thenReturn(Optional.of(setting));
        assertEquals("RECOMMENDATIONS_DISABLED",suggest(req(1)).getResolvedBy());
        verifyNoInteractions(rules,auto,prices,classification,inventory,addons,blockSettings);
    }

    @Test void administratorCanCorrectUnrecognizedProductWithoutManualPairRule() {
        var main=item(1,"House Special","Specials",1);var side=item(2,"Raita","Sides",1);
        setup(main,side);familyCatalogue(side);
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
        var override=new AppSetting();override.setKey("recommendation_family_1_1");override.setValue("BIRYANI");
        when(familySettings.findByKeyStartingWith("recommendation_family_1_")).thenReturn(List.of(override));
        var suggestions=suggest(req(1)).getSuggestions();
        assertEquals(1,suggestions.size());assertEquals("BIRYANI",suggestions.get(0).getSourceFamily());
        assertEquals(2L,suggestions.get(0).getItemId());
        assertTrue(families.overrides(2L).isEmpty());
    }
    @Test void explicitUnknownSuppressesInferredSemanticMatching() {
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        setup(main,side);familyCatalogue(side);
        var override=new AppSetting();override.setKey("recommendation_family_1_1");override.setValue("UNKNOWN");
        when(familySettings.findByKeyStartingWith("recommendation_family_1_")).thenReturn(List.of(override));
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
    }
    @Test void familyCorrectionIsScopedAndResetRestoresInference() {
        var main=item(1,"Masala Tea","Drinks",1);main.setProductType(ProductType.PREPARED_FOOD);
        when(menu.findByIdAndLocationId(1L,1L)).thenReturn(Optional.of(main));
        assertThrows(IllegalArgumentException.class,()->families.set(2L,1L,FoodRelationshipPolicy.Family.COFFEE));
        assertEquals(FoodRelationshipPolicy.Family.COFFEE,families.set(1L,1L,FoodRelationshipPolicy.Family.COFFEE).effectiveFamily());
        verify(familySettings).save(argThat(s->"recommendation_family_1_1".equals(s.getKey())&&"COFFEE".equals(s.getValue())));
        var saved=new AppSetting();saved.setKey("recommendation_family_1_1");saved.setValue("COFFEE");
        when(familySettings.findById(saved.getKey())).thenReturn(Optional.of(saved));
        assertEquals(FoodRelationshipPolicy.Family.TEA,families.set(1L,1L,null).effectiveFamily());
        verify(familySettings).delete(saved);
    }

    private com.broandbro.qrapp.recommendation.dto.RecommendationDtos.CartRecommendationResponse suggest(CartRecommendationRequest request){
        return engine.getCartSuggestions(request,java.time.Instant.parse("2026-12-08T18:00:00Z"));
    }
    private static com.broandbro.qrapp.classification.dto.ClassificationDtos.ItemClassificationResponse tags(String... names){
        return com.broandbro.qrapp.classification.dto.ClassificationDtos.ItemClassificationResponse.builder()
            .mealTypes(Arrays.stream(names).map(n->com.broandbro.qrapp.classification.dto.ClassificationDtos.MealTypeView.builder().name(n).isActive(true).build()).toList()).build();
    }
    @Test void daypartUsesIndiaLocalTimeAndBoundaries(){
        assertEquals(MealTimeContext.Period.LATE_NIGHT,MealTimeContext.at(java.time.Instant.parse("2026-12-08T00:29:00Z")));
        assertEquals(MealTimeContext.Period.BREAKFAST,MealTimeContext.at(java.time.Instant.parse("2026-12-08T00:30:00Z")));
        assertEquals(MealTimeContext.Period.LUNCH,MealTimeContext.at(java.time.Instant.parse("2026-12-08T05:30:00Z")));
        assertEquals(MealTimeContext.Period.SNACK,MealTimeContext.at(java.time.Instant.parse("2026-12-08T09:30:00Z")));
        assertEquals(MealTimeContext.Period.DINNER,MealTimeContext.at(java.time.Instant.parse("2026-12-08T12:30:00Z")));
        assertEquals(MealTimeContext.Period.LATE_NIGHT,MealTimeContext.at(java.time.Instant.parse("2026-12-08T17:30:00Z")));
    }
    @Test void mealPeriodChangesRankingOfEquallyRelevantPairings(){
        var tea=item(1,"Masala Tea","Drinks",1);var morning=item(2,"Breakfast Samosa","Snacks",1);
        var evening=item(3,"Evening Samosa","Snacks",1);
        setup(tea,morning,evening);familyCatalogue(morning,evening);
        when(classification.getItemClassificationBatch(anyList(),eq(1L))).thenReturn(Map.of(2L,tags("Breakfast"),3L,tags("Snack")));
        var request=req(1);
        var morningResult=engine.getCartSuggestions(request,java.time.Instant.parse("2026-12-08T02:00:00Z"));
        var eveningResult=engine.getCartSuggestions(request,java.time.Instant.parse("2026-12-08T11:00:00Z"));
        assertEquals("BREAKFAST",morningResult.getMealPeriod());
        assertEquals("SNACK",eveningResult.getMealPeriod());
        assertEquals(2L,morningResult.getSuggestions().get(0).getItemId());
        assertEquals(3L,eveningResult.getSuggestions().get(0).getItemId());
    }
    @Test void timeContextDoesNotFilterOutValidFoodOrOverrideAnytime(){
        var tea=item(1,"Masala Tea","Drinks",1);var snack=item(2,"Samosa","Snacks",1);
        setup(tea,snack);familyCatalogue(snack);
        when(classification.getItemClassificationBatch(anyList(),eq(1L))).thenReturn(Map.of(2L,tags("Breakfast")));
        assertEquals(2L,engine.getCartSuggestions(req(1),java.time.Instant.parse("2026-12-08T11:00:00Z")).getSuggestions().get(0).getItemId());
        assertEquals(0,MealTimeContext.score(MealTimeContext.Period.SNACK,tags("Anytime","Breakfast"),FoodRelationshipPolicy.Family.SNACK));
        assertEquals(0,MealTimeContext.score(MealTimeContext.Period.SNACK,null,FoodRelationshipPolicy.Family.UNKNOWN));
        setMode(1,RecommendationPolicyService.Mode.OFF);
        assertEquals("RECOMMENDATIONS_DISABLED",engine.getCartSuggestions(req(1),java.time.Instant.parse("2026-12-08T11:00:00Z")).getResolvedBy());
    }

    @Test void familyAllowAddsNewSemanticPairWithoutIndividualRules(){
        var main=item(1,"Pizza","Mains",1);var side=item(2,"French Fries","Sides",1);
        setup(main,side);familyCatalogue(side);
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
        var setting=new AppSetting();setting.setKey("rec_family_rel_1_PIZZA:FRIES");setting.setValue("ALLOW");
        when(relationshipSettings.findByKeyStartingWith("rec_family_rel_1_")).thenReturn(List.of(setting));
        assertEquals(2L,suggest(req(1)).getSuggestions().get(0).getItemId());
        assertTrue(relationships.overrides(2L).isEmpty());
        setMode(1,RecommendationPolicyService.Mode.OFF);
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
    }
    @Test void familyBlockOverridesAutomaticManualAndLearnedEvidence(){
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        setup(main,side);familyCatalogue(side);
        when(rules.mealCompanions(1L,1L)).thenReturn(List.of(rule(main,side,10,PairingRole.SIDE)));
        when(auto.findAcceptedByItemIds(List.of(1L))).thenReturn(List.of(AutoSuggestion.builder().itemA(main).itemB(side).confidence(new BigDecimal("0.8")).coCount(10).build()));
        assertFalse(suggest(req(1)).getSuggestions().isEmpty());
        var setting=new AppSetting();setting.setKey("rec_family_rel_1_BIRYANI:RAITA");setting.setValue("BLOCK");
        when(relationshipSettings.findByKeyStartingWith("rec_family_rel_1_")).thenReturn(List.of(setting));
        assertTrue(suggest(req(1)).getSuggestions().isEmpty());
        assertFalse(FamilyRelationshipService.blocked(FoodRelationshipPolicy.Family.RAITA,FoodRelationshipPolicy.Family.BIRYANI,relationships.overrides(1L)));
    }
    @Test void familyPolicyResetAndSameRoleSafety(){
        var from=FoodRelationshipPolicy.Family.TEA;var to=FoodRelationshipPolicy.Family.BAKERY;
        assertFalse(relationships.set(1L,from,to,FamilyRelationshipService.Decision.BLOCK).allowed());
        verify(relationshipSettings).save(argThat(s->"rec_family_rel_1_TEA:BAKERY".equals(s.getKey())&&"BLOCK".equals(s.getValue())));
        var setting=new AppSetting();setting.setKey("rec_family_rel_1_TEA:BAKERY");
        when(relationshipSettings.findById(setting.getKey())).thenReturn(Optional.of(setting));
        assertTrue(relationships.set(1L,from,to,FamilyRelationshipService.Decision.AUTOMATIC).allowed());
        verify(relationshipSettings).delete(setting);
        assertThrows(IllegalArgumentException.class,()->relationships.set(1L,from,FoodRelationshipPolicy.Family.COFFEE,FamilyRelationshipService.Decision.ALLOW));
        assertThrows(IllegalArgumentException.class,()->relationships.set(1L,from,FoodRelationshipPolicy.Family.UNKNOWN,FamilyRelationshipService.Decision.ALLOW));
    }

    @Test void allCorrectionEndpointsRejectUnassignedLocationBeforeMutation(){
        var locationRepo=mock(LocationRepository.class);
        var access=mock(com.broandbro.qrapp.service.LocationAccessService.class);
        var users=mock(com.broandbro.qrapp.service.UserService.class);
        var auth=mock(org.springframework.security.core.Authentication.class);
        var user=mock(User.class);
        when(auth.getName()).thenReturn("fixture-admin");
        when(users.findByPhone("fixture-admin")).thenReturn(Optional.of(user));
        when(locationRepo.findById(2L)).thenReturn(Optional.of(Location.builder().id(2L).active(true).build()));
        doThrow(new org.springframework.security.access.AccessDeniedException("denied")).when(access).requireLocationAccess(user,2L);
        var blocks=mock(RecommendationPairBlockService.class);
        var products=mock(ProductFamilyService.class);
        var rel=mock(FamilyRelationshipService.class);
        var b=new com.broandbro.qrapp.recommendation.controller.RecommendationPairBlockAdminController(blocks,locationRepo,access,users);
        var p=new com.broandbro.qrapp.recommendation.controller.ProductFamilyAdminController(products,locationRepo,access,users);
        var f=new com.broandbro.qrapp.recommendation.controller.FamilyRelationshipAdminController(rel,locationRepo,access,users);
        var denied=org.springframework.security.access.AccessDeniedException.class;
        assertThrows(denied,()->b.list(2L,auth));
        assertThrows(denied,()->b.block(2L,new com.broandbro.qrapp.recommendation.controller.RecommendationPairBlockAdminController.PairRequest(1L,2L),auth));
        assertThrows(denied,()->b.unblock(2L,1L,2L,auth));
        assertThrows(denied,()->p.list(2L,auth));
        assertThrows(denied,()->p.set(2L,1L,new com.broandbro.qrapp.recommendation.controller.ProductFamilyAdminController.UpdateFamily(FoodRelationshipPolicy.Family.TEA),auth));
        assertThrows(denied,()->f.list(2L,auth));
        assertThrows(denied,()->f.set(2L,new com.broandbro.qrapp.recommendation.controller.FamilyRelationshipAdminController.Update(FoodRelationshipPolicy.Family.TEA,FoodRelationshipPolicy.Family.BAKERY,FamilyRelationshipService.Decision.ALLOW),auth));
        verifyNoInteractions(blocks,products,rel);
    }
    @Test void publicCustomerContractUsesSameMasterSwitchAsAdminPreview(){
        var main=item(1,"Biryani","Mains",1);var side=item(2,"Raita","Sides",1);
        setup(main,side);familyCatalogue(side);
        var request=new com.broandbro.qrapp.recommendation.dto.CartSuggestionsDtos.CartSuggestionsRequest();
        request.setCartItemIds(List.of(1L));request.setLocationId(1L);request.setCartTotal(BigDecimal.valueOf(200));request.setMaxResults(2);
        var customer=new CartSuggestionsService(engine);
        var preview=suggest(req(1));
        assertEquals(preview.getSuggestions().stream().map(s->s.getItemId()).toList(),customer.getSuggestions(request).getSuggestions().stream().map(s->s.getItemId()).toList());
        policies.setEnabled(1L,false);
        setMode(1,RecommendationPolicyService.Mode.OFF);
        var off=customer.getSuggestions(request);
        assertTrue(off.getSuggestions().isEmpty());
        assertNull(off.getMeal());assertNull(off.getBundle());
        assertEquals("RECOMMENDATIONS_DISABLED",suggest(req(1)).getResolvedBy());
    }
}
