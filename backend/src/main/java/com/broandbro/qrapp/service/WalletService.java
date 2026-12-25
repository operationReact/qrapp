package com.broandbro.qrapp.service;

import com.broandbro.qrapp.dto.CreateRazorpayOrderRequest;
import com.broandbro.qrapp.dto.CreateRazorpayOrderResponse;
import com.broandbro.qrapp.dto.WalletBalanceResponse;
import com.broandbro.qrapp.dto.WalletOverviewResponse;
import com.broandbro.qrapp.dto.WalletTransactionSummaryDto;
import com.broandbro.qrapp.entity.User;
import com.broandbro.qrapp.entity.WalletTransaction;
import com.broandbro.qrapp.enums.TransactionStatus;
import com.broandbro.qrapp.enums.TransactionType;
import com.broandbro.qrapp.exception.InsufficientBalanceException;
import com.broandbro.qrapp.repository.WalletRepository;
import com.broandbro.qrapp.repository.WalletTransactionRepository;
import com.broandbro.qrapp.repository.WalletTransactionRepository.TopUp;
import com.broandbro.qrapp.repository.RazorpayPaymentChecks;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Set;

@Service
public class WalletService {
    private static final Logger log = LoggerFactory.getLogger(WalletService.class);
    private static final Set<String> KINDS = Set.of("ALL", "ADDED", "SPENT", "REFUND");
    /** Stops a mistyped amount; Razorpay and PhonePe have limits of their own. */
    private static final BigDecimal MAX_TOP_UP = new BigDecimal("100000");

    private final WalletRepository walletRepository;
    private final WalletTransactionRepository txRepository;
    private final RazorpayService razorpayService;
    private final AppSettingService appSettingService;
    private final RazorpayPaymentChecks paymentChecks;

    public WalletService(WalletRepository walletRepository, WalletTransactionRepository txRepository, RazorpayService razorpayService,
                         AppSettingService appSettingService, RazorpayPaymentChecks paymentChecks) {
        this.walletRepository = walletRepository;
        this.txRepository = txRepository;
        this.razorpayService = razorpayService;
        this.appSettingService = appSettingService;
        this.paymentChecks = paymentChecks;
    }

    private Long walletId(User user) {
        Long userId = validateCurrentUser(user).getId();
        return walletRepository.findIdByUserId(userId).orElseGet(() -> {
            walletRepository.createIfMissing(userId);
            return walletRepository.findIdByUserId(userId).orElseThrow();
        });
    }

    @Transactional
    public WalletBalanceResponse getBalance(User user) {
        return new WalletBalanceResponse(walletRepository.readBalance(walletId(user)));
    }

    @Transactional
    public WalletOverviewResponse getOverview(User user) {
        Long id = walletId(user);
        return new WalletOverviewResponse(
                walletRepository.readBalance(id),
                txRepository.sumAmountByWalletIdAndTypeAndStatus(id, TransactionType.CREDIT, TransactionStatus.SUCCESS),
                txRepository.sumAmountByWalletIdAndTypeAndStatus(id, TransactionType.DEBIT, TransactionStatus.SUCCESS),
                txRepository.sumAmountByWalletIdAndStatus(id, TransactionStatus.PENDING),
                txRepository.countByWallet_IdAndTypeAndStatus(id, TransactionType.CREDIT, TransactionStatus.SUCCESS),
                txRepository.countByWallet_IdAndTypeAndStatus(id, TransactionType.DEBIT, TransactionStatus.SUCCESS),
                txRepository.findLatestCreatedAtByWalletId(id),
                txRepository.sumRefunds(id)
        );
    }

    @Transactional
    public Page<WalletTransactionSummaryDto> getTransactions(User user, String kind, Pageable pageable) {
        if (!KINDS.contains(kind)) throw new IllegalArgumentException("Unknown transaction filter");
        return txRepository.findSummaries(walletId(user), kind, pageable);
    }

    @Transactional
    public CreateRazorpayOrderResponse createRazorpayOrder(User user, CreateRazorpayOrderRequest req) {
        User currentUser = validateCurrentUser(user);
        BigDecimal amountRupees = validateTopUpAmount(req.getAmount());
        String receipt = "wallet_" + currentUser.getId();
        // Razorpay API requires paise → multiply by 100 here only
        long amountPaise = amountRupees.movePointRight(2).longValueExact();
        String orderId = razorpayService.createOrder(amountPaise, "INR", receipt);

        recordPendingTopUp(currentUser, amountRupees, orderId);
        paymentChecks.track(orderId, RazorpayPaymentChecks.WALLET_TOPUP);
        return new CreateRazorpayOrderResponse(
                orderId,
                razorpayService.getKeyId(),
                amountPaise,
                "INR"
        );
    }

    public BigDecimal validateTopUpAmount(Long rupees) {
        BigDecimal amount = BigDecimal.valueOf(validateAmount(rupees)).setScale(2);
        BigDecimal minTopUp = appSettingService.getWalletMinTopUp();
        if (amount.compareTo(minTopUp) < 0) {
            throw new IllegalArgumentException("Minimum top-up amount is ₹" + minTopUp.stripTrailingZeros().toPlainString());
        }
        if (amount.compareTo(MAX_TOP_UP) > 0) {
            throw new IllegalArgumentException("You can add up to ₹1,00,000 at a time");
        }
        return amount;
    }

    @Transactional
    public void recordPendingPhonePeTopUp(User user, BigDecimal amount, String reference) {
        recordPendingTopUp(user, amount, reference);
    }

    private void recordPendingTopUp(User user, BigDecimal amount, String reference) {
        txRepository.save(WalletTransaction.builder()
                .wallet(walletRepository.getReferenceById(walletId(user)))
                .amount(amount)
                .type(TransactionType.CREDIT)
                .status(TransactionStatus.PENDING)
                .providerOrderId(reference)
                .referenceId(reference)
                .description("Waiting for payment")
                .build());
    }

    /** Credits a top-up that PhonePe confirmed. Only called by PhonePePaymentService; repeats are ignored. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void completePhonePeTopUp(String reference) {
        completeTopUp(reference, reference);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void failPhonePeTopUp(String reference) {
        txRepository.closeTopUp(reference, "Payment was not completed");
    }

    /** Razorpay has the money. Safe to call from the app, the webhook and the checker at once: only one of them credits. */
    @Transactional
    public void completeRazorpayTopUp(String providerOrderId, String paymentId, Long paidPaise) {
        TopUp topUp = topUp(providerOrderId);
        if (paidPaise != null && topUp.getAmount().movePointRight(2).longValueExact() != paidPaise) {
            log.error("[Wallet] Top-up amount differs from the payment, not credited; check the Razorpay dashboard | providerOrderId={} paymentId={}",
                    providerOrderId, paymentId);
            txRepository.closeTopUp(providerOrderId, "Contact support about this payment");
            return;
        }
        completeTopUp(providerOrderId, paymentId);
    }

    @Transactional
    public void closeTopUp(String providerOrderId, String description) {
        txRepository.closeTopUp(providerOrderId, description);
    }

    @Transactional(readOnly = true)
    public boolean isTopUp(String providerOrderId) {
        return txRepository.findTopUp(providerOrderId).isPresent();
    }

    @Transactional(readOnly = true)
    public boolean isTopUpCredited(String providerOrderId) {
        // A top-up that no longer exists has nothing left to settle.
        return txRepository.findTopUp(providerOrderId).map(topUp -> topUp.getStatus() == TransactionStatus.SUCCESS).orElse(true);
    }

    @Transactional(readOnly = true)
    public TransactionStatus topUpStatus(User user, String providerOrderId) {
        return txRepository.findTopUp(providerOrderId)
                .filter(topUp -> topUp.getUserId().equals(validateCurrentUser(user).getId()))
                .map(TopUp::getStatus)
                .orElseThrow(() -> new IllegalArgumentException("Top-up not found"));
    }

    private void completeTopUp(String providerOrderId, String reference) {
        TopUp topUp = topUp(providerOrderId);
        if (txRepository.claimTopUp(providerOrderId, reference) == 0) return;
        walletRepository.credit(topUp.getWalletId(), topUp.getAmount());
        txRepository.recordTopUpBalance(providerOrderId, walletRepository.readBalance(topUp.getWalletId()));
        log.info("[Wallet] Top-up credited | walletId={} amount={} providerOrderId={}", topUp.getWalletId(), topUp.getAmount(), providerOrderId);
    }

    private TopUp topUp(String providerOrderId) {
        return txRepository.findTopUp(providerOrderId)
                .orElseThrow(() -> new IllegalStateException("Wallet top-up not found: " + providerOrderId));
    }

    /** Takes the money for an order, or throws and changes nothing. Runs in the order's transaction. */
    @Transactional
    public void payForOrder(User user, Long orderId, BigDecimal amount) {
        if (amount.signum() == 0) return; // Fully discounted.
        BigDecimal due = validateAmount(amount);
        Long id = walletId(user);
        if (walletRepository.debit(id, due) == 0) {
            throw new InsufficientBalanceException("Your wallet balance is too low for this order. Add money or choose another way to pay.");
        }
        record(id, TransactionType.DEBIT, due, "wallet_payment_order_" + orderId, orderId, "Order paid from wallet");
    }

    /** Credits back the amount paid from wallet for a cancelled order. Returns the refund reference. */
    @Transactional
    public String creditOrderRefund(User user, Long orderId, BigDecimal amount) {
        BigDecimal refund = validateAmount(amount);
        Long id = walletId(user);
        String reference = "wallet_refund_order_" + orderId;
        walletRepository.credit(id, refund);
        // The reference is unique in the database, so a second refund of the same order rolls back.
        record(id, TransactionType.CREDIT, refund, reference, orderId, "Refund for cancelled order");
        return reference;
    }

    /** Thanks a host whose Wall of Happiness post brought a party. The caller makes sure each party pays once. */
    @Transactional
    public void creditWallReward(User host, Long partyOrderId, BigDecimal amount) {
        BigDecimal reward = validateAmount(amount);
        Long id = walletId(host);
        walletRepository.credit(id, reward);
        record(id, TransactionType.CREDIT, reward, "wall_reward_party_" + partyOrderId, null, "Your party photos brought a new party");
    }

    private void record(Long walletId, TransactionType type, BigDecimal amount, String reference, Long orderId, String description) {
        txRepository.saveAndFlush(WalletTransaction.builder()
                .wallet(walletRepository.getReferenceById(walletId))
                .amount(amount)
                .type(type)
                .status(TransactionStatus.SUCCESS)
                .referenceId(reference)
                .orderId(orderId)
                .description(description)
                .balanceAfter(walletRepository.readBalance(walletId))
                .build());
    }

    private User validateCurrentUser(User user) {
        if (user == null || user.getId() == null) {
            throw new IllegalArgumentException("User authentication required");
        }
        return user;
    }

    private BigDecimal validateAmount(BigDecimal amount) {
        if (amount == null || amount.compareTo(BigDecimal.ZERO) <= 0) {
            throw new IllegalArgumentException("Amount must be greater than zero");
        }
        return amount.setScale(2, RoundingMode.HALF_UP);
    }

    private long validateAmount(Long amount) {
        if (amount == null || amount <= 0) {
            throw new IllegalArgumentException("Amount must be greater than zero");
        }
        return amount;
    }
}
