package com.broandbro.qrapp.recommendation.service;

import com.broandbro.qrapp.recommendation.dto.CartSuggestionsDtos.*;
import com.broandbro.qrapp.recommendation.dto.RecommendationDtos.CartRecommendationRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Customer and admin preview use the same bounded contextual ranking.
 * Legacy meal/bundle DTO slots remain compatible but are no longer populated:
 * only the checkout promotion engine can authorize a discount.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class CartSuggestionsService {
    private final RecommendationEngineService engine;
    public CartSuggestionsResponse getSuggestions(CartSuggestionsRequest req) {
        CartRecommendationRequest request = new CartRecommendationRequest();
        request.setItemIds(req.getCartItemIds());
        request.setCategoryIds(req.getCategoryIds());
        request.setCartTotal(req.getCartTotal());
        request.setMaxResults(req.getMaxResults());
        request.setLocationId(req.getLocationId());
        var result = engine.getCartSuggestions(request);
        return CartSuggestionsResponse.builder().suggestions(result.getSuggestions()).build();
    }
}
