package com.broandbro.qrapp.controller;

import com.broandbro.qrapp.analytics.config.AnalyticsCacheConfig;
import com.broandbro.qrapp.analytics.repository.MenuItemAnalyticsRepository;
import com.broandbro.qrapp.entity.MenuItem;
import com.broandbro.qrapp.entity.Category;
import com.broandbro.qrapp.entity.Tag;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.repository.MenuRepository;
import com.broandbro.qrapp.repository.CategoryRepository;
import com.broandbro.qrapp.repository.TagRepository;
import com.broandbro.qrapp.dto.MenuItemResponse;
import com.broandbro.qrapp.service.InventoryService;
import com.broandbro.qrapp.service.PricingService;
import com.broandbro.qrapp.service.LocationAccessService;
import com.broandbro.qrapp.service.UserService;
import com.broandbro.qrapp.service.TaxCalculationService;
import com.broandbro.qrapp.enums.ProductType;
import com.broandbro.qrapp.service.DishPriceRequests;
import com.broandbro.qrapp.enums.OrderingAvailability;
import com.broandbro.qrapp.repository.LocationRepository;
import com.broandbro.qrapp.repository.TaxProfileRepository;
import com.broandbro.qrapp.repository.InventoryRepository;
import com.broandbro.qrapp.repository.InventoryAuditRepository;
import com.broandbro.qrapp.entity.Inventory;
import com.broandbro.qrapp.entity.InventoryAudit;
import com.broandbro.qrapp.enums.InventoryMode;
import com.broandbro.qrapp.enums.InventoryAuditActionType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.cache.annotation.Caching;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;

import org.springframework.util.StringUtils;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

import jakarta.validation.Valid;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import jakarta.servlet.http.HttpServletRequest;

import com.broandbro.qrapp.event.MenuItemCreatedEvent;
import org.springframework.context.ApplicationEventPublisher;


@RestController
@RequestMapping("/menu")
public class MenuController {

    private static final Logger log = LoggerFactory.getLogger(MenuController.class);
    private static final int DEFAULT_MENU_PAGE = 0;
    private static final int DEFAULT_MENU_SIZE = 200;
    private static final int MAX_MENU_SIZE = 200;
    private static final int DEFAULT_RECOMMENDED_LIMIT = 6;
    private static final int MAX_RECOMMENDED_LIMIT = 24;

    private final MenuRepository repo;
    private final CategoryRepository categoryRepository;
    private final TagRepository tagRepository;
    private final InventoryService inventoryService;
    private final PricingService pricingService;
    private final ApplicationEventPublisher eventPublisher;
    private final MenuItemAnalyticsRepository analyticsMenuItemRepo;
    private final LocationRepository locationRepository;
    private final LocationAccessService locationAccessService;
    private final UserService userService;
    private final com.broandbro.qrapp.repository.VendorRepository vendorRepository;
    private final TaxCalculationService taxCalculationService;
    private final TaxProfileRepository taxProfileRepository;
    @Autowired
    private com.broandbro.qrapp.service.PreOrderScheduleService preOrderScheduleService;
    @Autowired
    private DishPriceRequests priceRequests;
    @Autowired
    private InventoryRepository inventoryRepository;
    @Autowired
    private InventoryAuditRepository inventoryAuditRepository;

    public MenuController(MenuRepository repo, CategoryRepository categoryRepository,
                          TagRepository tagRepository, InventoryService inventoryService,
                          PricingService pricingService, ApplicationEventPublisher eventPublisher,
                          MenuItemAnalyticsRepository analyticsMenuItemRepo,
                          LocationRepository locationRepository,
                          LocationAccessService locationAccessService, UserService userService) {
        this(repo, categoryRepository, tagRepository, inventoryService, pricingService, eventPublisher,
                analyticsMenuItemRepo, locationRepository, locationAccessService, userService, null,
                new TaxCalculationService(), null);
    }

    @Autowired
    public MenuController(MenuRepository repo, CategoryRepository categoryRepository,
                          TagRepository tagRepository, InventoryService inventoryService,
                          PricingService pricingService, ApplicationEventPublisher eventPublisher,
                          MenuItemAnalyticsRepository analyticsMenuItemRepo,
                          LocationRepository locationRepository,
                          LocationAccessService locationAccessService, UserService userService,
                          com.broandbro.qrapp.repository.VendorRepository vendorRepository,
                          TaxCalculationService taxCalculationService,
                          TaxProfileRepository taxProfileRepository) {
        this.repo = repo;
        this.categoryRepository = categoryRepository;
        this.tagRepository = tagRepository;
        this.inventoryService = inventoryService;
        this.pricingService = pricingService;
        this.eventPublisher = eventPublisher;
        this.analyticsMenuItemRepo = analyticsMenuItemRepo;
        this.locationRepository = locationRepository;
        this.locationAccessService = locationAccessService;
        this.userService = userService;
        this.vendorRepository = vendorRepository;
        this.taxCalculationService = taxCalculationService;
        this.taxProfileRepository = taxProfileRepository;
    }

    @Autowired
    @Qualifier("analyticsCacheManager")
    private CacheManager analyticsCacheManager;

    @Value("${app.upload.dir:uploads}")
    private String uploadDir;

    // helper to store uploaded file under the uploads directory and return public URL
    private String storeUploadedFile(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) return null;
        Path uploadPath = Paths.get(uploadDir).toAbsolutePath();
        Files.createDirectories(uploadPath);
        String original = StringUtils.cleanPath(file.getOriginalFilename() == null ? "file" : file.getOriginalFilename());
        String filename = UUID.randomUUID() + "_" + original;
        Path target = uploadPath.resolve(filename);
        try (InputStream in = file.getInputStream()) {
            Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
        }
        return "/uploads/" + filename;
    }

    @GetMapping
    @Cacheable(
            cacheNames = "menu",
            key = "#locationId + ':' + (#isVeg == null ? 'all' : #isVeg) + ':' + " +
                    "(#categoryId == null ? 'all' : #categoryId) + ':' + " +
                    "(#recommended == null ? 'all' : #recommended) + ':' + " +
                    "(#page == null ? 0 : #page) + ':' + (#size == null ? 200 : #size)",
            sync = true
    )
    public List<MenuItemResponse> getMenu(
            @RequestParam Long locationId,
            @RequestParam(value = "isVeg", required = false) Boolean isVeg,
            @RequestParam(value = "categoryId", required = false) Long categoryId,
            @RequestParam(value = "recommended", required = false) Boolean recommended,
            @RequestParam(value = "page", defaultValue = "0") Integer page,
            @RequestParam(value = "size", defaultValue = "200") Integer size
    ) {
        int safePage = page == null ? DEFAULT_MENU_PAGE : Math.max(0, page);
        int safeSize = size == null ? DEFAULT_MENU_SIZE : Math.max(1, Math.min(size, MAX_MENU_SIZE));
        requireActiveLocation(locationId);
        List<MenuItem> items = repo.findByFilters(locationId, isVeg, categoryId, recommended, PageRequest.of(safePage, safeSize));
        // Batch-load all active prices in ONE query instead of N individual queries
        List<Long> ids = items.stream().map(MenuItem::getId).toList();
        Map<Long, BigDecimal> priceMap = pricingService.getCurrentSellingPrices(ids);
        Map<Long, InventoryService.MenuItemAvailability> availabilityMap = inventoryService.getAvailability(items);
        return items.stream()
            .map(item -> buildMenuItemResponse(item, priceMap.get(item.getId()), availabilityMap.get(item.getId())))
            .toList();
    }

    @GetMapping("/retail")
    public List<MenuItemResponse> getRetailMenu(@RequestParam Long locationId,
                                                @RequestParam(defaultValue = "200") Integer size) {
        requireActiveLocation(locationId);
        int safeSize = Math.max(1, Math.min(size == null ? 200 : size, MAX_MENU_SIZE));
        List<MenuItem> items = repo.findVisibleByLocationAndProductType(
                locationId, ProductType.RETAIL_PRODUCT, PageRequest.of(0, safeSize));
        List<Long> ids = items.stream().map(MenuItem::getId).toList();
        Map<Long, BigDecimal> priceMap = pricingService.getCurrentSellingPrices(ids);
        Map<Long, InventoryService.MenuItemAvailability> availabilityMap = inventoryService.getAvailability(items);
        return items.stream()
                .map(item -> buildMenuItemResponse(item, priceMap.get(item.getId()), availabilityMap.get(item.getId())))
                .toList();
    }


    @GetMapping("/recommended")
    @Cacheable(cacheNames = "menuRecommended",
            key = "#locationId + ':' + (#limit == null ? 'default' : #limit)",
            sync = true)
    public List<MenuItemResponse> getRecommendedMenu(
            @RequestParam Long locationId,
            @RequestParam(value = "limit", required = false) Integer limit) {
        requireActiveLocation(locationId);
        int safeLimit = limit == null ? DEFAULT_RECOMMENDED_LIMIT : Math.max(1, Math.min(limit, MAX_RECOMMENDED_LIMIT));
        List<MenuItem> items = repo.findTopRecommended(locationId, PageRequest.of(0, safeLimit));
        List<Long> ids = items.stream().map(MenuItem::getId).toList();
        Map<Long, BigDecimal> priceMap = pricingService.getCurrentSellingPrices(ids);
        Map<Long, InventoryService.MenuItemAvailability> availabilityMap = inventoryService.getAvailability(items);
        return items.stream()
            .map(item -> buildMenuItemResponse(item, priceMap.get(item.getId()), availabilityMap.get(item.getId())))
            .toList();
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @ResponseStatus(HttpStatus.CREATED)
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public MenuItem addMenuItem(
            @RequestParam Long locationId,
            @Valid @RequestBody MenuItem item,
            org.springframework.security.core.Authentication authentication) {
        if (!DishPriceRequests.decidesPrices(requireManagementLocation(locationId, authentication))) item.setAvailable(false); // It has no price yet.
        item.setLocation(locationRepository.findById(locationId).orElseThrow());
        item.setCategory(resolveCategory(item.getCategory(), locationId));
        // Ensure id is null so a new entity is created rather than updated
        item.setId(null);
        item.setOrderingAvailability(parseOrderingAvailability(item.getOrderingAvailability() == null ? "REGULAR_ONLY" : item.getOrderingAvailability().name(), item));
        MenuItem saved = repo.save(item);
        String categoryName = saved.getCategory() != null ? saved.getCategory().getName() : null;
        eventPublisher.publishEvent(new MenuItemCreatedEvent(this, saved.getId(), saved.getName(), categoryName, saved.getIsVeg()));
        return saved;
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public ResponseEntity<?> addMenuItemMultipart(
            @RequestPart("name") String name,
            @RequestPart(value = "price",          required = false) String priceStr,
            @RequestPart(value = "categoryId",     required = false) String categoryIdStr,
            @RequestPart(value = "description",    required = false) String description,
            @RequestPart(value = "available",      required = false) String availableStr,
            @RequestPart(value = "isHidden",       required = false) String isHiddenStr,
            @RequestPart(value = "recommended",    required = false) String recommendedStr,
            @RequestPart(value = "tagId",          required = false) String tagIdStr,
            @RequestPart(value = "isVeg",          required = false) String isVegStr,
            @RequestPart(value = "inventoryMode",  required = false) String inventoryModeStr,
            @RequestPart(value = "estimatedCost",  required = false) String estimatedCostStr,
            @RequestPart(value = "targetProfitPercent", required = false) String targetProfitStr,
            @RequestPart(value = "productType", required = false) String productTypeStr,
            @RequestPart(value = "orderingAvailability", required = false) String orderingAvailability,
            @RequestPart(value = "mrp", required = false) String mrpStr,
            @RequestPart(value = "purchaseCost", required = false) String purchaseCostStr,
            @RequestPart(value = "barcode", required = false) String barcode,
            @RequestPart(value = "taxProfileId", required = false) String taxProfileIdStr,
            @RequestPart(value = "initialStock", required = false) String initialStockStr,
            @RequestPart(value = "imageUrl",       required = false) String imageUrlStr,
            @RequestPart(value = "image",          required = false) MultipartFile image
            , @RequestParam Long locationId,
            org.springframework.security.core.Authentication authentication
    ) {
        try {
            boolean decidesPrices = DishPriceRequests.decidesPrices(requireManagementLocation(locationId, authentication));
            if (!decidesPrices) {
                if (productTypeStr != null && !productTypeStr.isBlank() && !ProductType.PREPARED_FOOD.name().equalsIgnoreCase(productTypeStr.trim()))
                    return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", "Add packaged products in MRP Product."));
                DishPriceRequests.check(parseMoney(estimatedCostStr, "estimatedCost"), parseTargetProfit(targetProfitStr, true, null));
                priceStr = null; // Bro & Bro decides it.
            }
            MenuItem item = new MenuItem();
            item.setId(null);
            item.setLocation(locationRepository.findById(locationId).orElseThrow());
            item.setName(name == null ? "" : name);
            if (productTypeStr != null && !productTypeStr.isBlank()) {
                item.setProductType(ProductType.valueOf(productTypeStr.trim().toUpperCase()));
            }
            item.setOrderingAvailability(parseOrderingAvailability(orderingAvailability == null ? "REGULAR_ONLY" : orderingAvailability, item));
            item.setBarcode(trimToNull(barcode));
            item.setMrp(parseMoney(mrpStr, "mrp"));
            item.setPurchaseCost(parseMoney(purchaseCostStr, "purchaseCost"));
            if (taxProfileIdStr != null && !taxProfileIdStr.isBlank()) {
                item.setTaxProfile(taxProfileRepository.findById(Long.parseLong(taxProfileIdStr))
                        .orElseThrow(() -> new IllegalArgumentException("Tax profile not found")));
            }
            double price = 0.0;
            if (priceStr != null && !priceStr.isBlank()) {
                try {
                    price = Double.parseDouble(priceStr);
                } catch (NumberFormatException nfe) {
                    return ResponseEntity.badRequest().body("Invalid price format");
                }
            }
            final double resolvedPrice = price;
            // Set category if categoryId is provided
            if (categoryIdStr != null && !categoryIdStr.isBlank()) {
                try {
                    Long categoryId = Long.parseLong(categoryIdStr);
                    Category category = categoryRepository.findByIdAndLocationIdAndIsDeletedFalse(categoryId, locationId)
                            .orElseThrow(() -> new RuntimeException("Category not found with id: " + categoryId));
                    item.setCategory(category);
                } catch (NumberFormatException nfe) {
                    return ResponseEntity.badRequest().body("Invalid category ID format");
                }

            }
            validateProduct(item, resolvedPrice);
            if (item.getProductType() == ProductType.RETAIL_PRODUCT) {
                item.setInventoryMode(InventoryMode.LIMITED);
            }

            item.setDescription(description);

            // available defaults to true; honour the explicit flag when sent
            if (availableStr != null) {
                item.setAvailable(Boolean.parseBoolean(availableStr));
            } else {
                item.setAvailable(true);
            }
            boolean showWhenLive = !decidesPrices && Boolean.TRUE.equals(item.getAvailable());
            if (!decidesPrices) item.setAvailable(false); // Until it has a price.

            // Set inventory fields with proper defaults
            item.setIsHidden(isHiddenStr != null && Boolean.parseBoolean(isHiddenStr));

            // Set inventory mode
            if (inventoryModeStr != null && !inventoryModeStr.isBlank()) {
                try {
                    item.setInventoryMode(com.broandbro.qrapp.enums.InventoryMode.valueOf(inventoryModeStr.toUpperCase()));
                } catch (IllegalArgumentException e) {
                    return ResponseEntity.badRequest().body("Invalid inventory mode: " + inventoryModeStr);
                }
            }

            item.setRecommended(Boolean.parseBoolean(recommendedStr));

            // Set tag if tagId is provided
            if (tagIdStr != null && !tagIdStr.isBlank()) {
                try {
                    Long tagId = Long.parseLong(tagIdStr);
                    Tag tag = tagRepository.findById(tagId)
                            .orElseThrow(() -> new RuntimeException("Tag not found with id: " + tagId));
                    item.setTag(tag);
                } catch (NumberFormatException nfe) {
                    return ResponseEntity.badRequest().body("Invalid tag ID format");
                }
            }

            if (isVegStr != null) {
                item.setIsVeg(Boolean.parseBoolean(isVegStr));
            }
            item.setTargetProfitPercent(parseTargetProfit(targetProfitStr, true, null));
            // Set estimated cost for profitability tracking
            if (estimatedCostStr != null && !estimatedCostStr.isBlank()) {
                try {
                    BigDecimal estimatedCost = new BigDecimal(estimatedCostStr);
                    if (estimatedCost.compareTo(BigDecimal.ZERO) >= 0) {
                        item.setEstimatedCost(estimatedCost);
                    }
                } catch (NumberFormatException nfe) {
                    return ResponseEntity.badRequest().body("Invalid estimatedCost format");
                }
            }
            if (image != null && !image.isEmpty()) {
                try {
                    String url = storeUploadedFile(image);
                    item.setImageUrl(url);
                } catch (IOException ioe) {
                    log.error("Failed to store uploaded image", ioe);
                    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to store image");
                }
            } else if (imageUrlStr != null && !imageUrlStr.isBlank()) {
                // URL image provided instead of a file
                item.setImageUrl(imageUrlStr.trim());
            }
            MenuItem saved = repo.save(item);
            if (saved.getProductType() == ProductType.RETAIL_PRODUCT) {
                long initialStock = parseQuantity(initialStockStr);
                Inventory inventory = Inventory.builder().menuItem(saved)
                        .availableQuantity(initialStock).reservedQuantity(0L)
                        .lowStockThreshold(10L).build();
                inventoryRepository.save(inventory);
                if (initialStock > 0) {
                    inventoryAuditRepository.save(InventoryAudit.builder()
                            .menuItemId(saved.getId())
                            .actionType(InventoryAuditActionType.OPENING_STOCK)
                            .oldQuantity(0L).newQuantity(initialStock)
                            .reason("Retail product opening stock").build());
                }
            }
            // Persist initial selling price in history table
            if (resolvedPrice > 0) {
                pricingService.setSellingPrice(new com.broandbro.qrapp.dto.pricing.PriceSetRequest(
                        saved.getId(),
                        java.math.BigDecimal.valueOf(resolvedPrice),
                        null,
                        "Initial price set on creation"
                ));
            }
            if (!decidesPrices) askForPrice(saved, locationId, saved.getEstimatedCost(), saved.getTargetProfitPercent(), showWhenLive, authentication);
            // Publish event to trigger async AI image generation (only when no image was uploaded)
            if (image == null || image.isEmpty()) {
                String catName = saved.getCategory() != null ? saved.getCategory().getName() : null;
                eventPublisher.publishEvent(new MenuItemCreatedEvent(this, saved.getId(), saved.getName(), catName, saved.getIsVeg()));
            }
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);
        } catch (org.springframework.web.server.ResponseStatusException ex) {
            return refused(ex);
        } catch (RuntimeException ex) {
            log.error("Failed to create menu item (multipart)", ex);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ex.getMessage());
        } catch (Exception ex) {
            log.error("Failed to create menu item (multipart)", ex);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to create menu item");
        }
    }

    private BigDecimal parseMoney(String value, String field) {
        if (value == null || value.isBlank()) return null;
        try {
            return new BigDecimal(value).setScale(2, java.math.RoundingMode.HALF_UP);
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid " + field + " format");
        }
    }

    private void validateProduct(MenuItem item, double resolvedPrice) {
        if (item.getProductType() != ProductType.RETAIL_PRODUCT) return;
        if (item.getCategory() == null) throw new IllegalArgumentException("Category is required");
        if (item.getMrp() == null || item.getMrp().compareTo(BigDecimal.ZERO) <= 0)
            throw new IllegalArgumentException("MRP must be greater than zero");
        BigDecimal selling = resolvedPrice > 0 ? BigDecimal.valueOf(resolvedPrice) : BigDecimal.ZERO;
        if (selling.compareTo(BigDecimal.ZERO) <= 0 || selling.compareTo(item.getMrp()) > 0)
            throw new IllegalArgumentException("Selling price must be greater than zero and not exceed MRP");
        if (item.getPurchaseCost() == null || item.getPurchaseCost().compareTo(BigDecimal.ZERO) < 0)
            throw new IllegalArgumentException("Purchase cost must be zero or greater");
        if (item.getTaxProfile() == null)
            throw new IllegalArgumentException("GST rate is required for retail products");
    }

    private String trimToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

    private long parseQuantity(String value) {
        if (value == null || value.isBlank()) return 0L;
        try {
            long quantity = Long.parseLong(value);
            if (quantity < 0) throw new IllegalArgumentException("Initial stock cannot be negative");
            return quantity;
        } catch (NumberFormatException ex) {
            throw new IllegalArgumentException("Invalid initialStock format");
        }
    }

    // --- Flexible single PUT handler (handles JSON, multipart, raw bytes) ---
    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> updateMenuItemFlexible(
            @PathVariable Long id,
            HttpServletRequest request,
            @RequestHeader(value = "X-Filename", required = false) String xFilename
            , @RequestParam Long locationId,
            org.springframework.security.core.Authentication authentication
    ) {
        boolean decidesPrices = DishPriceRequests.decidesPrices(requireManagementLocation(locationId, authentication));
        Optional<MenuItem> o = repo.findByIdAndLocationId(id, locationId);
        if (o.isEmpty()) return ResponseEntity.notFound().build();
        MenuItem existing = o.get();
        if (existing.getCatalogProduct() != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", "CATALOG_PROJECTION_READ_ONLY",
                    "message", "This is an MRP product. Change it in Admin > MRP Product."));
        }

        String contentType = request.getContentType();
        try {
            if (contentType != null && contentType.toLowerCase().startsWith("multipart/")) {
                // multipart/form-data - use MultipartHttpServletRequest to access files and params
                if (request instanceof org.springframework.web.multipart.MultipartHttpServletRequest mreq) {
                    // params
                    String rawMode = mreq.getParameter("orderingAvailability");
                    OrderingAvailability nextMode = rawMode == null ? existing.getOrderingAvailability() : parseOrderingAvailability(rawMode, existing);
                    String name = mreq.getParameter("name");
                    String priceStr = mreq.getParameter("price");
                    String categoryIdStr = mreq.getParameter("categoryId");
                    String description = mreq.getParameter("description");
                    String isHiddenStr = mreq.getParameter("isHidden");
                    String recommendedStr = mreq.getParameter("recommended");
                    String tagIdStr = mreq.getParameter("tagId");
                    String isVegStr = mreq.getParameter("isVeg");
                    String inventoryModeStr = mreq.getParameter("inventoryMode");
                    String vendorIdStr = mreq.getParameter("vendorId");
                    String fulfillmentTypeStr = mreq.getParameter("fulfillmentType");
                    String availableStr = mreq.getParameter("available");
                    boolean costProvided = mreq.getParameterMap().containsKey("estimatedCost");
                    BigDecimal nextCost = parseMenuUpdateCost(mreq.getParameter("estimatedCost"), costProvided, existing.getEstimatedCost());
                    BigDecimal nextProfit = parseTargetProfit(mreq.getParameter("targetProfitPercent"),
                            mreq.getParameterMap().containsKey("targetProfitPercent"), existing.getTargetProfitPercent());
                    BigDecimal nextPrice = decidesPrices ? parseMenuUpdatePrice(priceStr) : null;
                    Boolean nextAvailable = availableStr == null ? null : Boolean.parseBoolean(availableStr);
                    if (Boolean.TRUE.equals(nextAvailable) && nextCost == null) return missingEstimatedCost();
                    boolean firstPrice = !decidesPrices && waitsForPrice(existing, nextAvailable); // Shown once it has its price.
                    boolean asksForPrice = !decidesPrices && costProvided && nextCost != null;
                    if (firstPrice && !asksForPrice) return priceComing();
                    if (asksForPrice) DishPriceRequests.check(nextCost, nextProfit == null ? BigDecimal.ZERO : nextProfit);

                    // Store the file before applying any database mutations.
                    MultipartFile file = mreq.getFile("image");
                    String uploadedUrl = file != null && !file.isEmpty() ? storeUploadedFile(file) : null;
                    if (decidesPrices) {
                        if (costProvided) existing.setEstimatedCost(nextCost);
                        existing.setTargetProfitPercent(nextProfit);
                    }
                    if (nextAvailable != null) existing.setAvailable(nextAvailable);

                    if (name != null) existing.setName(name);
                    if (nextPrice != null) {
                        pricingService.setSellingPrice(new com.broandbro.qrapp.dto.pricing.PriceSetRequest(
                                existing.getId(), nextPrice, null, "Price updated via admin"));
                    }

                    if (categoryIdStr != null && !categoryIdStr.isBlank()) {
                        try {
                            Long categoryId = Long.parseLong(categoryIdStr);
                            Category category = categoryRepository.findByIdAndLocationIdAndIsDeletedFalse(categoryId, locationId)
                                    .orElseThrow(() -> new RuntimeException("Category not found with id: " + categoryId));
                            existing.setCategory(category);
                        } catch (NumberFormatException ex) { /* ignore */ }
                    }
                    if (description != null) existing.setDescription(description);
                    if (isHiddenStr != null) existing.setIsHidden(Boolean.parseBoolean(isHiddenStr));
                    if (recommendedStr != null) existing.setRecommended(Boolean.parseBoolean(recommendedStr));
                    if (inventoryModeStr != null && !inventoryModeStr.isBlank()) {
                        try {
                            existing.setInventoryMode(com.broandbro.qrapp.enums.InventoryMode.valueOf(inventoryModeStr.toUpperCase()));
                        } catch (IllegalArgumentException ex) { /* ignore */ }
                    }
                    if (tagIdStr != null && !tagIdStr.isBlank()) {
                        try {
                            Long tagId = Long.parseLong(tagIdStr);
                            Tag tag = tagRepository.findById(tagId)
                                    .orElseThrow(() -> new RuntimeException("Tag not found with id: " + tagId));
                            existing.setTag(tag);
                        } catch (NumberFormatException ex) { /* ignore */ }
                    }
                    if (isVegStr != null) existing.setIsVeg(Boolean.parseBoolean(isVegStr));
                    applyVendorFields(existing, vendorIdStr, fulfillmentTypeStr);

                    if (uploadedUrl != null) existing.setImageUrl(uploadedUrl);
                    existing.setOrderingAvailability(nextMode);

                    if (firstPrice) existing.setAvailable(false);
                    MenuItem saved = repo.save(existing);
                    if (asksForPrice) askForPrice(saved, locationId, nextCost, parseTargetProfit(mreq.getParameter("targetProfitPercent"), true, null), firstPrice, authentication);
                    return ResponseEntity.ok(saved);
                } else {
                    // If multipart resolver didn't wrap it, fall back to attempting parsing as multipart is not available
                    return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE).body("Multipart request required");
                }
            }

            if (contentType != null && contentType.toLowerCase().contains("application/json")) {
                // JSON body
                com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
                java.util.Map<String, Object> payload = mapper.readValue(request.getInputStream(), new com.fasterxml.jackson.core.type.TypeReference<>(){});

                OrderingAvailability nextMode = payload.containsKey("orderingAvailability") ? parseOrderingAvailability(String.valueOf(payload.get("orderingAvailability")), existing) : existing.getOrderingAvailability();
                boolean costProvided = payload.containsKey("estimatedCost");
                BigDecimal nextCost = parseMenuUpdateCost(payload.get("estimatedCost"), costProvided, existing.getEstimatedCost());
                BigDecimal nextProfit = parseTargetProfit(payload.get("targetProfitPercent"),
                        payload.containsKey("targetProfitPercent"), existing.getTargetProfitPercent());
                BigDecimal nextPrice = decidesPrices ? parseMenuUpdatePrice(payload.get("price")) : null;
                Boolean nextAvailable = payload.containsKey("available")
                        ? Boolean.parseBoolean(String.valueOf(payload.get("available"))) : null;
                if (Boolean.TRUE.equals(nextAvailable) && nextCost == null) return missingEstimatedCost();
                boolean firstPrice = !decidesPrices && waitsForPrice(existing, nextAvailable); // Shown once it has its price.
                boolean asksForPrice = !decidesPrices && costProvided && nextCost != null;
                if (firstPrice && !asksForPrice) return priceComing();
                if (asksForPrice) DishPriceRequests.check(nextCost, nextProfit == null ? BigDecimal.ZERO : nextProfit);

                // ── Payload audit log ──────────────────────────────────────────────────────
                log.info("[MenuUpdate] PUT /menu/{} — received payload keys: {}", id, payload.keySet());
                log.info("[MenuUpdate] Payload imageUrl value: '{}' (present={}, null={})",
                        payload.get("imageUrl"),
                        payload.containsKey("imageUrl"),
                        payload.get("imageUrl") == null);
                // ──────────────────────────────────────────────────────────────────────────
                // reuse defensive update logic
                if (payload.containsKey("name")) existing.setName((String) payload.getOrDefault("name", existing.getName()));
                if (nextPrice != null) {
                    pricingService.setSellingPrice(new com.broandbro.qrapp.dto.pricing.PriceSetRequest(
                            existing.getId(), nextPrice, null, "Price updated via admin JSON"));
                }
                if (payload.containsKey("categoryId")) {
                    Object c = payload.get("categoryId");
                    if (c != null) {
                        try {
                            Long categoryId = c instanceof Number ? ((Number)c).longValue() : Long.parseLong(String.valueOf(c));
                            Category category = categoryRepository.findByIdAndLocationIdAndIsDeletedFalse(categoryId, locationId)
                                    .orElseThrow(() -> new RuntimeException("Category not found with id: " + categoryId));
                            existing.setCategory(category);
                        } catch (Exception ex) { /* ignore */ }
                    }
                }
                if (payload.containsKey("description")) existing.setDescription((String) payload.getOrDefault("description", existing.getDescription()));
                if (payload.containsKey("isHidden")) {
                    Object h = payload.get("isHidden");
                    boolean hid = h instanceof Boolean ? (Boolean)h : Boolean.parseBoolean(String.valueOf(h));
                    existing.setIsHidden(hid);
                }
                if (payload.containsKey("recommended")) {
                    Object r = payload.get("recommended");
                    boolean rec = r instanceof Boolean ? (Boolean) r : Boolean.parseBoolean(String.valueOf(r));
                    existing.setRecommended(rec);
                }
                if (payload.containsKey("inventoryMode")) {
                    Object im = payload.get("inventoryMode");
                    if (im != null) {
                        try {
                            existing.setInventoryMode(com.broandbro.qrapp.enums.InventoryMode.valueOf(String.valueOf(im).toUpperCase()));
                        } catch (Exception ex) { /* ignore */ }
                    }
                }
                if (payload.containsKey("tagId")) {
                    Object t = payload.get("tagId");
                    if (t != null) {
                        try {
                            Long tagId = t instanceof Number ? ((Number)t).longValue() : Long.parseLong(String.valueOf(t));
                            Tag tag = tagRepository.findById(tagId)
                                    .orElseThrow(() -> new RuntimeException("Tag not found with id: " + tagId));
                            existing.setTag(tag);
                        } catch (Exception ex) { /* ignore */ }
                    }
                }
                if (payload.containsKey("isVeg")) {
                    Object v = payload.get("isVeg");
                    boolean iv = v instanceof Boolean ? (Boolean)v : Boolean.parseBoolean(String.valueOf(v));
                    existing.setIsVeg(iv);
                }
                if (payload.containsKey("vendorId") || payload.containsKey("fulfillmentType")) {
                    Object vendorId = payload.get("vendorId");
                    applyVendorFields(existing, payload.containsKey("vendorId") && vendorId == null ? "null" : (vendorId == null ? null : String.valueOf(vendorId)),
                            payload.get("fulfillmentType") == null ? null : String.valueOf(payload.get("fulfillmentType")));
                }
                existing.setOrderingAvailability(nextMode);
                if (nextAvailable != null) existing.setAvailable(nextAvailable);
                if (decidesPrices) {
                    if (costProvided) existing.setEstimatedCost(nextCost);
                    existing.setTargetProfitPercent(nextProfit);
                }
                if (payload.containsKey("imageUrl") && payload.get("imageUrl") != null) {
                    String newUrl = ((String) payload.get("imageUrl")).trim();
                    String oldUrl = existing.getImageUrl();
                    log.info("[MenuUpdate] imageUrl change detected for menuItemId={} | OLD='{}' | NEW='{}'", id, oldUrl, newUrl);
                    existing.setImageUrl(newUrl);
                    // Direct SQL update to guarantee imageUrl is persisted regardless of Hibernate session state
                    int rows = repo.updateImageUrl(id, locationId, newUrl.isBlank() ? null : newUrl, java.time.Instant.now());
                    log.info("[MenuUpdate] Direct SQL updateImageUrl for menuItemId={} | rows updated={} | url='{}'", id, rows, newUrl);
                    if (rows == 0) {
                        log.warn("[MenuUpdate] ⚠ updateImageUrl affected 0 rows for menuItemId={} — imageUrl may NOT have been persisted!", id);
                    } else {
                        log.info("[MenuUpdate] ✔ imageUrl successfully persisted for menuItemId={}", id);
                    }
                } else {
                    log.debug("[MenuUpdate] imageUrl not in payload or null for menuItemId={} — keeping existing '{}'", id, existing.getImageUrl());
                }

                if (firstPrice) existing.setAvailable(false);
                MenuItem saved = repo.save(existing);
                if (asksForPrice) askForPrice(saved, locationId, nextCost, parseTargetProfit(payload.get("targetProfitPercent"), true, null), firstPrice, authentication);
                return ResponseEntity.ok(saved);
            }

            // Fallback: treat body as raw bytes (octet-stream or unknown content type)
            try (InputStream in = request.getInputStream()) {
                String original = xFilename != null && !xFilename.isBlank() ? StringUtils.cleanPath(xFilename) : "upload";
                String filename = UUID.randomUUID() + "_" + original;
                Path uploadPath = Paths.get(uploadDir).toAbsolutePath();
                Files.createDirectories(uploadPath);
                Path target = uploadPath.resolve(filename);
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
                String url = "/uploads/" + filename;
                existing.setImageUrl(url);
                MenuItem saved = repo.save(existing);
                return ResponseEntity.ok(saved);
            } catch (IOException ioe) {
                log.error("Failed to store raw uploaded image", ioe);
                return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to store image");
            }

        } catch (org.springframework.web.server.ResponseStatusException ex) {
            return refused(ex);
        } catch (InvalidMenuUpdateValue ex) {
            return ResponseEntity.badRequest().body(Map.of("error", "INVALID_MENU_VALUE", "message", ex.getMessage()));
        } catch (IOException ex) {
            log.error("Failed to process update request", ex);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Failed to process request");
        }
    }

    private static final class InvalidMenuUpdateValue extends IllegalArgumentException {
        InvalidMenuUpdateValue(String message) { super(message); }
    }

    private static BigDecimal parseMenuUpdateCost(Object raw, boolean provided, BigDecimal current) {
        if (!provided) return current;
        if (raw == null || raw.toString().isBlank()) return null;
        return parseNonNegativeAmount(raw, "Estimated cost");
    }

    private static BigDecimal parseTargetProfit(Object raw, boolean provided, BigDecimal current) {
        if (!provided) return current;
        if (raw == null || raw.toString().isBlank()) return null;
        BigDecimal percent = parseNonNegativeAmount(raw, "Profit percentage");
        if (percent.compareTo(BigDecimal.valueOf(1000)) > 0)
            throw new InvalidMenuUpdateValue("Profit percentage must be 1000 or less.");
        return percent.setScale(2, java.math.RoundingMode.HALF_UP);
    }

    private static BigDecimal parseMenuUpdatePrice(Object raw) {
        if (raw == null || raw.toString().isBlank()) return null;
        return parseNonNegativeAmount(raw, "Price");
    }

    private static BigDecimal parseNonNegativeAmount(Object raw, String field) {
        try {
            BigDecimal amount = new BigDecimal(raw.toString().trim());
            if (amount.signum() >= 0) return amount;
        } catch (NumberFormatException ignored) { }
        throw new InvalidMenuUpdateValue(field + " must be a valid non-negative amount.");
    }

    private static ResponseEntity<?> missingEstimatedCost() {
        return ResponseEntity.unprocessableEntity().body(Map.of(
                "error", "MISSING_ESTIMATED_COST",
                "message", "Estimated cost is required to activate this menu item. Set an estimated cost (₹) and try again.",
                "field", "estimatedCost"));
    }

    private void applyVendorFields(MenuItem item, String vendorIdValue, String fulfillmentTypeValue) {
        if (vendorIdValue != null) {
            if (vendorIdValue.isBlank() || "null".equalsIgnoreCase(vendorIdValue)) {
                item.setVendor(null);
            } else {
                Long vendorId = Long.parseLong(vendorIdValue);
                com.broandbro.qrapp.entity.Vendor vendor = vendorRepository.findById(vendorId)
                        .orElseThrow(() -> new IllegalArgumentException("vendor_not_found"));
                if (item.getLocation() != null && !vendorRepository.isLinkedToLocation(vendorId, item.getLocation().getId())) {
                    throw new IllegalArgumentException("vendor_location_mismatch");
                }
                item.setVendor(vendor);
            }
        }
        if (fulfillmentTypeValue != null && !fulfillmentTypeValue.isBlank()) {
            item.setFulfillmentType(com.broandbro.qrapp.enums.FulfillmentType.valueOf(fulfillmentTypeValue.toUpperCase()));
        }
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    public ResponseEntity<?> deleteMenuItem(
            @PathVariable Long id,
            @RequestParam Long locationId,
            org.springframework.security.core.Authentication authentication) {
        requireManagementLocation(locationId, authentication);
        Optional<MenuItem> optItem = repo.findByIdAndLocationId(id, locationId);
        if (optItem.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        MenuItem item = optItem.get();
        if (item.getCatalogProduct() != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", "CATALOG_PROJECTION_READ_ONLY",
                    "message", "This is an MRP product. Change it in Admin > MRP Product."));
        }
        item.setIsDeleted(true);
        repo.save(item);
        log.info("Soft-deleted menu item id={} name='{}'", id, item.getName());
        return ResponseEntity.noContent().build();
    }


    /**
     * Helper method to convert MenuItem entity to MenuItemResponse DTO
    /**
     * Builds a MenuItemResponse from a MenuItem entity and a pre-loaded selling price.
     * The price is sourced from MenuItemSellingPriceHistory (batch-loaded by the caller)
     * to avoid N+1 queries. Null price means no active price record exists.
     */
    private MenuItemResponse buildMenuItemResponse(
            MenuItem item,
            BigDecimal price,
            InventoryService.MenuItemAvailability availability) {
        Long vendorId = item.getVendor() != null ? item.getVendor().getId() : null;
        com.broandbro.qrapp.entity.Product catalogProduct = item.getCatalogProduct();

        return MenuItemResponse.builder()
            .id(item.getId())
            .name(catalogProduct == null ? item.getName() : catalogProduct.getName())
            .productType(item.getProductType())
            .orderingAvailability(item.getOrderingAvailability())
            .description(catalogProduct == null ? item.getDescription() : catalogProduct.getDescription())
            .locationId(item.getLocation() != null ? item.getLocation().getId() : null)
            .price(price == null ? null : taxCalculationService
                    .calculateInclusive(price, item.getTaxProfile()).totalAmount())
            .mrp(item.getMrp())
            .imageUrl(catalogProduct == null ? item.getImageUrl() : catalogProduct.getImageUrl())
            .isVeg(item.getIsVeg())
            .recommended(item.isRecommended())
            .category(item.getCategory())
            .tag(item.getTag())
            .vendorId(vendorId)
            .fulfillmentType(item.getFulfillmentType())
            .inventoryMode(item.getInventoryMode())
            .isHidden(item.getIsHidden())
            .available(availability.orderable())
            .createdAt(item.getCreatedAt())
            .updatedAt(item.getUpdatedAt())
            .stockStatus(availability.stockStatus())
            .estimatedCost(item.getEstimatedCost())
            .build();
    }

    @PatchMapping("/{id}/tax")
    @PreAuthorize("hasRole('SUPER_ADMIN')") // It changes the price split, and answers with the price.
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> updateTaxConfiguration(
            @PathVariable Long id,
            @RequestParam Long locationId,
            @RequestBody TaxConfigurationRequest request,
            org.springframework.security.core.Authentication authentication) {
        requireManagementLocation(locationId, authentication);
        MenuItem item = repo.findByIdAndLocationId(id, locationId).orElse(null);
        if (item == null) return ResponseEntity.notFound().build();
        if (item.getCatalogProduct() != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", "CATALOG_PROJECTION_READ_ONLY",
                    "message", "This is an MRP product. Change it in Admin > MRP Product."));
        }
        var profile = taxProfileRepository.findById(request.taxProfileId())
                .orElseThrow(() -> new IllegalArgumentException("Tax profile not found: " + request.taxProfileId()));
        item.setTaxProfile(profile);
        item.setHsnSac(request.hsnSac() == null ? profile.getHsnSac() : request.hsnSac().trim());
        MenuItem saved = repo.save(item);
        BigDecimal basePrice = pricingService.getCurrentSellingPrice(id);
        var preview = taxCalculationService.calculateInclusive(basePrice, profile);
        return ResponseEntity.ok(Map.of(
                "menuItemId", saved.getId(),
                "taxProfileId", profile.getId(),
                "taxProfileCode", profile.getCode(),
                "hsnSac", saved.getHsnSac() == null ? "" : saved.getHsnSac(),
                "basePrice", preview.taxableAmount(),
                "gstRate", preview.gstRate(),
                "gstAmount", preview.totalTax(),
                "customerPrice", preview.totalAmount()));
    }

    private static OrderingAvailability parseOrderingAvailability(String raw, MenuItem item) {
        final OrderingAvailability mode;
        try { mode = OrderingAvailability.valueOf(raw); }
        catch (RuntimeException e) { throw new InvalidMenuUpdateValue("Invalid ordering availability"); }
        if (item.getProductType() != ProductType.PREPARED_FOOD && mode != OrderingAvailability.REGULAR_ONLY)
            throw new InvalidMenuUpdateValue("Only prepared food can be enabled for pre-orders");
        return mode;
    }

    public record OrderingAvailabilityRow(Long id, String name, String category, boolean available, boolean hidden, OrderingAvailability orderingAvailability, List<String> mealPeriods) {}
    public record MealPeriodsUpdate(List<Long> itemIds, List<String> mealPeriods) {}
    public record OrderingAvailabilityUpdate(List<Long> itemIds, OrderingAvailability orderingAvailability) {}

    @GetMapping("/ordering-availability")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<OrderingAvailabilityRow> orderingAvailability(@RequestParam Long locationId, org.springframework.security.core.Authentication authentication) {
        requireManagementLocation(locationId, authentication);
        var periods = preOrderScheduleService.periods(locationId);
        return repo.findByLocationIdAndIsDeletedFalse(locationId).stream()
            .filter(item -> item.getProductType() == ProductType.PREPARED_FOOD && item.getCatalogProduct() == null)
            .map(item -> new OrderingAvailabilityRow(item.getId(), item.getName(), item.getCategory() == null ? "" : item.getCategory().getName(),
            Boolean.TRUE.equals(item.getAvailable()), Boolean.TRUE.equals(item.getIsHidden()), item.getOrderingAvailability(),
            com.broandbro.qrapp.service.PreOrderScheduleService.activePeriodIds(item, periods)))
            .sorted(java.util.Comparator.comparing(OrderingAvailabilityRow::name, String.CASE_INSENSITIVE_ORDER)).toList();
    }

    @PatchMapping("/ordering-availability")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> updateOrderingAvailability(@RequestParam Long locationId, @RequestBody OrderingAvailabilityUpdate body,
            org.springframework.security.core.Authentication authentication) {
        requireManagementLocation(locationId, authentication);
        if (body == null || body.itemIds() == null || body.itemIds().isEmpty() || body.itemIds().size() > 200 || body.itemIds().stream().anyMatch(java.util.Objects::isNull) || body.orderingAvailability() == null)
            return ResponseEntity.badRequest().body(Map.of("message", "Select 1 to 200 prepared dishes and a valid ordering mode"));
        List<Long> ids = body.itemIds().stream().distinct().toList();
        List<MenuItem> items = repo.findByIdInAndLocationId(ids, locationId);
        if (items.size() != ids.size() || items.stream().anyMatch(item -> Boolean.TRUE.equals(item.getIsDeleted()) || item.getProductType() != ProductType.PREPARED_FOOD || item.getCatalogProduct() != null))
            return ResponseEntity.badRequest().body(Map.of("message", "All selected dishes must be prepared food belonging to this food court"));
        items.forEach(item -> item.setOrderingAvailability(body.orderingAvailability()));
        repo.saveAll(items);
        return ResponseEntity.ok(Map.of("updated", items.size()));
    }

    /** Sets the pre-order meal periods for up to 200 dishes; an empty list means every period. */
    @PatchMapping("/preorder-meal-periods")
    @PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true)
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> updatePreOrderMealPeriods(@RequestParam Long locationId, @RequestBody MealPeriodsUpdate body,
            org.springframework.security.core.Authentication authentication) {
        requireManagementLocation(locationId, authentication);
        if (body == null || body.itemIds() == null || body.itemIds().isEmpty() || body.itemIds().size() > 200 || body.itemIds().stream().anyMatch(java.util.Objects::isNull))
            return ResponseEntity.badRequest().body(Map.of("message", "Select 1 to 200 prepared dishes"));
        java.util.Set<String> known = preOrderScheduleService.periods(locationId).stream()
            .map(com.broandbro.qrapp.service.PreOrderScheduleService.MealPeriod::id).collect(java.util.stream.Collectors.toSet());
        List<String> periods = body.mealPeriods() == null ? List.of() : body.mealPeriods().stream().filter(java.util.Objects::nonNull).map(String::trim).distinct().toList();
        if (!known.containsAll(periods))
            return ResponseEntity.badRequest().body(Map.of("message", "Choose meal periods set up for this food court"));
        List<Long> ids = body.itemIds().stream().distinct().toList();
        List<MenuItem> items = repo.findByIdInAndLocationId(ids, locationId);
        if (items.size() != ids.size() || items.stream().anyMatch(item -> Boolean.TRUE.equals(item.getIsDeleted()) || item.getProductType() != ProductType.PREPARED_FOOD || item.getCatalogProduct() != null))
            return ResponseEntity.badRequest().body(Map.of("message", "All selected dishes must be prepared food belonging to this food court"));
        String value = periods.isEmpty() ? null : String.join(",", periods);
        items.forEach(item -> item.setPreorderMealPeriods(value));
        repo.saveAll(items);
        return ResponseEntity.ok(Map.of("updated", items.size()));
    }

    public record TaxConfigurationRequest(Long taxProfileId, String hsnSac) {}

    // ── Profitability: Update Estimated Cost ──────────────────────────────────

    /**
     * PATCH /admin/menu/{id}/estimated-cost
     * Sets (or clears) the estimated per-unit cost for a menu item.
     * Used by the admin profitability dashboard to configure costs for SELF_PREPARED items.
     */
@PatchMapping("/{id}/estimated-cost")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
@Caching(evict = {
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true),
    @CacheEvict(cacheManager = "analyticsCacheManager",
                cacheNames  = {AnalyticsCacheConfig.CACHE_TOP_ITEMS, AnalyticsCacheConfig.CACHE_DASHBOARD},
                allEntries  = true)
})
public ResponseEntity<?> updateEstimatedCost(
            @PathVariable Long id,
            @RequestParam Long locationId,
            @RequestBody java.util.Map<String, BigDecimal> body,
            org.springframework.security.core.Authentication authentication) {

        User who = requireManagementLocation(locationId, authentication);
        Optional<MenuItem> optItem = repo.findByIdAndLocationId(id, locationId);
        if (optItem.isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        MenuItem item = optItem.get();
        if (item.getCatalogProduct() != null) {
            return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", "CATALOG_PROJECTION_READ_ONLY",
                    "message", "This is an MRP product. Change it in Admin > MRP Product."));
        }
        BigDecimal cost = body.get("estimatedCost");
        if (cost != null && cost.compareTo(BigDecimal.ZERO) < 0) {
            return ResponseEntity.badRequest().body("estimatedCost must be >= 0");
        }
        if (!DishPriceRequests.decidesPrices(who)) {
            try { return ResponseEntity.ok(Map.of("id", id, "waiting", askForPrice(item, locationId, cost, body.get("targetProfitPercent"), false, authentication))); }
            catch (org.springframework.web.server.ResponseStatusException ex) { return refused(ex); }
        }
        BigDecimal previousCost = item.getEstimatedCost();
        item.setEstimatedCost(cost);
        repo.save(item);

        // Immediately backfill analytics_menu_item so the profitability dashboard
        // shows the new cost without waiting for the next nightly scheduler run.
        BigDecimal effectiveCost = cost != null ? cost : BigDecimal.ZERO;
        int rowsUpdated = analyticsMenuItemRepo.updateEstimatedCostForItem(id, effectiveCost);
        log.info("[CostAudit] estimatedCost updated | item={} name='{}' | was={} | now={} | analyticsRowsUpdated={}",
                id, item.getName(), previousCost, cost, rowsUpdated);

        return ResponseEntity.ok(java.util.Map.of(
                "id", id,
                "estimatedCost", effectiveCost,
                "previousCost", previousCost != null ? previousCost : BigDecimal.ZERO));
    }

    /**
     * POST /admin/menu/bulk-estimated-cost
     * Bulk-updates the estimated cost for multiple menu items in a single request.
     * Each entry may set or clear the cost (null = clear).
     * Items that would result in an active item with no cost are skipped with an error entry.
     */
@PostMapping("/bulk-estimated-cost")
@PreAuthorize("hasAnyRole('ADMIN', 'SUPERUSER', 'SUPER_ADMIN', 'MANAGER')")
@Caching(evict = {
    @CacheEvict(cacheNames = {"menu", "menuRecommended"}, allEntries = true),
    @CacheEvict(cacheManager = "analyticsCacheManager",
                cacheNames  = {AnalyticsCacheConfig.CACHE_TOP_ITEMS, AnalyticsCacheConfig.CACHE_DASHBOARD},
                allEntries  = true)
})
    @org.springframework.transaction.annotation.Transactional
    public ResponseEntity<?> bulkUpdateEstimatedCost(
            @RequestParam Long locationId,
            @RequestBody List<java.util.Map<String, Object>> updates,
            org.springframework.security.core.Authentication authentication) {
        boolean decidesPrices = DishPriceRequests.decidesPrices(requireManagementLocation(locationId, authentication));

        int updated = 0;
        List<java.util.Map<String, Object>> errors = new java.util.ArrayList<>();

        for (java.util.Map<String, Object> entry : updates) {
            Object rawId   = entry.get("id");
            Object rawCost = entry.get("estimatedCost");

            if (rawId == null) { continue; }

            long itemId;
            try { itemId = rawId instanceof Number ? ((Number) rawId).longValue() : Long.parseLong(String.valueOf(rawId)); }
            catch (NumberFormatException e) { continue; }

            Optional<MenuItem> optItem = repo.findByIdAndLocationId(itemId, locationId);
            if (optItem.isEmpty()) {
                errors.add(Map.of("id", itemId, "error", "Item not found"));
                continue;
            }
            MenuItem item = optItem.get();

            BigDecimal newCost = null;
            if (rawCost != null) {
                try {
                    newCost = new BigDecimal(String.valueOf(rawCost));
                    if (newCost.compareTo(BigDecimal.ZERO) < 0) {
                        errors.add(Map.of("id", itemId, "error", "Cost must be >= 0"));
                        continue;
                    }
                } catch (NumberFormatException e) {
                    errors.add(Map.of("id", itemId, "error", "Invalid cost format"));
                    continue;
                }

            }

            if (!decidesPrices) {
                if (item.getCatalogProduct() != null) { errors.add(Map.of("id", itemId, "error", "Change it in MRP Product")); continue; }
                BigDecimal profit;
                try {
                    profit = entry.get("targetProfitPercent") == null ? null : new BigDecimal(String.valueOf(entry.get("targetProfitPercent")));
                    DishPriceRequests.check(newCost, profit == null ? BigDecimal.ZERO : profit);
                } catch (NumberFormatException e) {
                    errors.add(Map.of("id", itemId, "error", "Invalid profit format"));
                    continue;
                } catch (org.springframework.web.server.ResponseStatusException e) {
                    errors.add(Map.of("id", itemId, "error", String.valueOf(e.getReason())));
                    continue;
                }
                askForPrice(item, locationId, newCost, profit, false, authentication);
                updated++;
                continue;
            }

            BigDecimal previousCost = item.getEstimatedCost();
            item.setEstimatedCost(newCost);
            repo.save(item);

            // Backfill analytics immediately so the dashboard reflects the new cost.
            BigDecimal effectiveCost = newCost != null ? newCost : BigDecimal.ZERO;
            analyticsMenuItemRepo.updateEstimatedCostForItem(itemId, effectiveCost);
            log.info("[CostAudit] estimatedCost BULK updated | item={} name='{}' | was={} | now={}",
                    itemId, item.getName(), previousCost, newCost);
            updated++;
        }

        return ResponseEntity.ok(Map.of(
                "updated", updated,
                "errors",  errors,
                "timestamp", java.time.Instant.now().toString()
        ));
    }

    private void requireActiveLocation(Long locationId) {
        locationRepository.findById(locationId)
                .filter(location -> Boolean.TRUE.equals(location.getActive()))
                .orElseThrow(() -> new IllegalArgumentException("location_not_found_or_inactive"));
    }

    private User requireManagementLocation(
            Long locationId, org.springframework.security.core.Authentication authentication) {
        requireActiveLocation(locationId);
        User user = userService.findByPhone(authentication.getName()).orElseThrow();
        locationAccessService.requireLocationAccess(user, locationId);
        return user;
    }

    private static ResponseEntity<?> refused(org.springframework.web.server.ResponseStatusException ex) {
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive())
            org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus().setRollbackOnly();
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("message", String.valueOf(ex.getReason())));
    }

    /** Sends one dish's cost and profit to a super admin, who decides its price. Says whether it now waits for them. */
    private boolean askForPrice(MenuItem item, Long locationId, BigDecimal cost, BigDecimal profit, boolean showWhenLive,
                                org.springframework.security.core.Authentication authentication) {
        return priceRequests.ask(locationId, item.getId(), item.getName(), item.getCategory() == null ? null : item.getCategory().getName(),
                cost, profit, showWhenLive, authentication.getName());
    }

    /** A dish with no price yet can't be shown to customers by anyone but a super admin. */
    private boolean waitsForPrice(MenuItem item, Boolean nextAvailable) {
        return Boolean.TRUE.equals(nextAvailable) && !Boolean.TRUE.equals(item.getAvailable())
                && pricingService.getCurrentSellingPrices(List.of(item.getId())).get(item.getId()) == null;
    }

    private static ResponseEntity<?> priceComing() {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", "WAITING_FOR_PRICE",
                "message", "Bro & Bro is checking this dish. You can show it once it has a price."));
    }

    private Category resolveCategory(Category category, Long locationId) {
        if (category == null) return null;
        return categoryRepository.findByIdAndLocationIdAndIsDeletedFalse(category.getId(), locationId)
                .orElseThrow(() -> new IllegalArgumentException("category_location_mismatch"));
    }
}
