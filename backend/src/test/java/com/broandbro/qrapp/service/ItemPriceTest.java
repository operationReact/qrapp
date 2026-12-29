package com.broandbro.qrapp.service;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

/** The same figures are checked for the menu editor in frontend/src/lib/itemPricing.test.js. */
class ItemPriceTest {
    static final ItemPrice.Terms OPERATOR = new ItemPrice.Terms(true, 7, 10, 1.99, 18, 18), OWN = new ItemPrice.Terms(false, 0, 0, 1.99, 18, 18);

    static long price(int cost, int profit, ItemPrice.Terms terms) {
        return ItemPrice.selling(BigDecimal.valueOf(cost), BigDecimal.valueOf(profit), BigDecimal.valueOf(5), terms).longValueExact();
    }

    @Test void costAndProfitGiveANeatSellingPrice() {
        int[][] sums = {{50, 50, 100, 80}, {35, 50, 70, 59}, {20, 40, 39, 30}, {80, 60, 175, 139}, {10, 0, 15, 15}, {8, 20, 15, 10}, {120, 35, 220, 175}};
        for (int[] sum : sums) {
            assertEquals(sum[2], price(sum[0], sum[1], OPERATOR), "operator " + sum[0] + " at " + sum[1] + "%");
            assertEquals(sum[3], price(sum[0], sum[1], OWN), "own " + sum[0] + " at " + sum[1] + "%");
        }
    }

    @Test void everyPriceEndsIn0Or5Or9AndNeverLosesMoney() {
        for (var terms : new ItemPrice.Terms[] {OPERATOR, OWN}) for (int cost = 1; cost <= 400; cost++) for (int profit : new int[] {0, 5, 50, 120}) {
            long price = price(cost, profit, terms), exact = ItemPrice.lowest(cost, profit, 5, terms);
            assertTrue(price % 10 == 0 || price % 10 == 5 || price % 10 == 9, cost + " " + profit + " gave " + price);
            assertTrue(ItemPrice.left(price, 5, terms) >= cost, cost + " " + profit + " loses money at " + price);
            assertTrue(exact - price <= 2 && price - exact <= 4, cost + " " + profit + " moved from " + exact + " to " + price);
        }
    }

    @Test void nearestWinsAndATieGoesUp() {
        long[][] near = {{81, 80}, {82, 80}, {83, 85}, {84, 85}, {86, 85}, {87, 89}, {88, 89}, {89, 89}, {90, 90}, {1, 5}};
        for (long[] n : near) assertEquals(n[1], ItemPrice.neat(n[0], 1), "from " + n[0]);
        assertEquals(85, ItemPrice.neat(82, 81), "Never below the price that covers the cost");
    }

    @Test void noPriceWhenTheChargesTakeEverything() {
        assertNull(ItemPrice.selling(BigDecimal.TEN, BigDecimal.TEN, BigDecimal.valueOf(5), new ItemPrice.Terms(true, 60, 40, 1.99, 18, 18)));
    }
}
