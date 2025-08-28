// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title USDCChipsGatewayV3
 * @notice Production-ready on/off-ramp: players buy chips with USDC (off-chain ledger) and redeem chips for USDC.
 * @dev
 *  - No on-chain chip token: your DB is the source of truth. This contract moves USDC and emits events for DB sync.
 *  - Two redeem paths:
 *      1) role-gated: only addresses with REDEEMER_ROLE can call `redeemChipsForUSDC`.
 *      2) voucher: anyone can call `redeemWithVoucher` with a valid EIP-712 signature from AUTHORIZER_ROLE.
 *  - USDC assumed to have 6 decimals. All USDC inputs/outputs use token decimals (i.e., 6).
 */
contract USDCChipsGatewayV3 is Ownable, AccessControl, Pausable, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    /// @notice Role that can trigger direct redemptions (backend).
    bytes32 public constant REDEEMER_ROLE = keccak256("REDEEMER_ROLE");

    /// @notice Role that can sign voucher redemptions.
    bytes32 public constant AUTHORIZER_ROLE = keccak256("AUTHORIZER_ROLE");

    /// @notice USDC token (or USDC-like token) used for settlement (6 decimals expected).
    IERC20 public immutable usdc;

    /// @notice Chips per 1 USDC (e.g., 100 = 1 USDC -> 100 chips).
    uint256 public chipsPerUSDC;

    /// @notice Buy fee in basis points (0..10000).
    uint256 public buyFeeBps;

    /// @dev EIP-712 typehash for voucher redemption.
    bytes32 public constant REDEEM_TYPEHASH = keccak256(
        "Redeem(address player,uint256 chips,uint256 usdcOut,bytes32 orderId,uint256 deadline,uint256 fid)"
    );

    /// @notice Prevent replay of vouchers (use orderId as unique key).
    mapping(bytes32 => bool) public usedVouchers;

    /// @notice Emitted when a buy occurs. Backend should credit chips on this event.
    event ChipsPurchased(address indexed buyer, uint256 usdcPaid, uint256 feeUSDC, uint256 chipsCredited, bytes32 indexed orderId, uint256 fid);

    /// @notice Emitted when a redeem occurs. Backend should debit chips on this event.
    event ChipsRedeemed(address indexed player, uint256 chipsDebited, uint256 usdcPayout, bytes32 indexed orderId, address indexed caller, uint256 fid);

    event RateUpdated(uint256 oldRate, uint256 newRate);
    event BuyFeeUpdated(uint256 oldFeeBps, uint256 newFeeBps);

    // ---------- Custom errors ----------
    error ZeroAddress();
    error ZeroAmount();
    error InvalidRate();
    error FeeTooHigh();
    error LiquidityShortfall();
    error VoucherExpired();
    error VoucherUsed();
    error UnauthorizedSigner();

    /**
     * @notice Construct the gateway.
     * @param usdc_ Address of the USDC token on this network (must be ERC20).
     * @param chipsPerUSDC_ Initial conversion rate (chips per 1 USDC).
     * @param owner_ Initial owner / default admin (required for OZ Ownable v5).
     * @param initialRedeemer Address to grant REDEEMER_ROLE (optional, pass 0 if none).
     * @param initialAuthorizer Address to grant AUTHORIZER_ROLE (optional, pass 0 if none).
     */
    constructor(
        address usdc_,
        uint256 chipsPerUSDC_,
        address owner_,
        address initialRedeemer,
        address initialAuthorizer
    ) Ownable(owner_) EIP712("USDCChipsGateway", "3") {
        if (usdc_ == address(0) || owner_ == address(0)) revert ZeroAddress();
        if (chipsPerUSDC_ == 0) revert InvalidRate();

        usdc = IERC20(usdc_);
        chipsPerUSDC = chipsPerUSDC_;

        _grantRole(DEFAULT_ADMIN_ROLE, owner_);
        if (initialRedeemer != address(0)) _grantRole(REDEEMER_ROLE, initialRedeemer);
        if (initialAuthorizer != address(0)) _grantRole(AUTHORIZER_ROLE, initialAuthorizer);
    }

    // ---------- Admin ----------

    /**
     * @notice Update conversion rate.
     * @param newChipsPerUSDC New chips per 1 USDC.
     */
    function setRate(uint256 newChipsPerUSDC) external onlyOwner {
        if (newChipsPerUSDC == 0) revert InvalidRate();
        emit RateUpdated(chipsPerUSDC, newChipsPerUSDC);
        chipsPerUSDC = newChipsPerUSDC;
    }

    /**
     * @notice Update buy fee.
     * @param newFeeBps Fee in bps (0..10000).
     */
    function setBuyFeeBps(uint256 newFeeBps) external onlyOwner {
        if (newFeeBps > 10_000) revert FeeTooHigh();
        emit BuyFeeUpdated(buyFeeBps, newFeeBps);
        buyFeeBps = newFeeBps;
    }

    function pause() external onlyOwner { _pause(); }
    function unpause() external onlyOwner { _unpause(); }

    /**
     * @notice Withdraw USDC from contract (treasury operations).
     * @param to Recipient.
     * @param amount USDC amount (6 decimals).
     */
    function withdrawUSDC(address to, uint256 amount) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        usdc.safeTransfer(to, amount);
    }

    // ---------- Views / Quotes ----------

    /**
     * @notice Quote chips for USDC under current fee/rate.
     * @param usdcAmount USDC amount (6 decimals).
     * @return chipsOut Chips to credit off-chain.
     * @return feeUSDC Fee portion of usdcAmount.
     */
    function quoteChipsForUSDC(uint256 usdcAmount) public view returns (uint256 chipsOut, uint256 feeUSDC) {
        feeUSDC = (usdcAmount * buyFeeBps) / 10_000;
        uint256 netUSDC = usdcAmount - feeUSDC;
        chipsOut = (netUSDC * chipsPerUSDC) / 1e6;
    }

    /**
     * @notice Quote USDC for chips for redemption.
     * @param chipAmount Chips amount.
     * @return usdcOut USDC (6 decimals).
     */
    function quoteUSDCForChips(uint256 chipAmount) public view returns (uint256 usdcOut) {
        usdcOut = (chipAmount * 1e6) / chipsPerUSDC;
    }

    // ---------- Buy flow ----------

    /**
     * @notice Buy chips by transferring USDC to this contract. Caller must approve USDC first.
     * @param usdcAmount USDC amount (6 decimals).
     * @param orderId Optional external correlation id.
     * @param fid Farcaster ID of the user.
     */
    function buyChips(uint256 usdcAmount, bytes32 orderId, uint256 fid) external nonReentrant whenNotPaused {
        if (usdcAmount == 0) revert ZeroAmount();
        (uint256 chipsOut, uint256 feeUSDC) = quoteChipsForUSDC(usdcAmount);
        if (chipsOut == 0) revert ZeroAmount();
        usdc.safeTransferFrom(msg.sender, address(this), usdcAmount);
        emit ChipsPurchased(msg.sender, usdcAmount, feeUSDC, chipsOut, orderId, fid);
    }

    // ---------- Redeem (role gated) ----------

    /**
     * @notice Redeem chips for USDC. Only callable by addresses with REDEEMER_ROLE.
     * @param player Recipient address.
     * @param chipAmount Chips to redeem (off-chain debit expected).
     * @param orderId External correlation id.
     * @param fid Farcaster ID of the user.
     */
    function redeemChipsForUSDC(address player, uint256 chipAmount, bytes32 orderId, uint256 fid)
        external
        nonReentrant
        whenNotPaused
        onlyRole(REDEEMER_ROLE)
    {
        if (player == address(0)) revert ZeroAddress();
        if (chipAmount == 0) revert ZeroAmount();
        uint256 usdcOut = quoteUSDCForChips(chipAmount);
        if (usdcOut == 0) revert ZeroAmount();
        if (usdc.balanceOf(address(this)) < usdcOut) revert LiquidityShortfall();
        usdc.safeTransfer(player, usdcOut);
        emit ChipsRedeemed(player, chipAmount, usdcOut, orderId, msg.sender, fid);
    }

    // ---------- Redeem (voucher / EIP-712) ----------

    /**
     * @notice Redeem using an off-chain signed voucher from an AUTHORIZER_ROLE key.
     * @param player Recipient.
     * @param chips Chips to redeem (off-chain debit expected).
     * @param usdcOut USDC to pay out (6 decimals).
     * @param orderId Unique id for this redemption (used as voucher id).
     * @param deadline Unix timestamp when voucher expires.
     * @param signature EIP-712 signature from an AUTHORIZER_ROLE signer.
     * @param fid Farcaster ID of the user.
     */
    function redeemWithVoucher(
        address player,
        uint256 chips,
        uint256 usdcOut,
        bytes32 orderId,
        uint256 deadline,
        bytes calldata signature,
        uint256 fid
    ) external nonReentrant whenNotPaused {
        if (block.timestamp > deadline) revert VoucherExpired();
        if (player == address(0)) revert ZeroAddress();
        if (chips == 0 || usdcOut == 0) revert ZeroAmount();
        if (usedVouchers[orderId]) revert VoucherUsed();
        
        bytes32 structHash = keccak256(abi.encode(REDEEM_TYPEHASH, player, chips, usdcOut, orderId, deadline, fid));
        bytes32 digest = _hashTypedDataV4(structHash);
        address signer = ECDSA.recover(digest, signature);
        if (!hasRole(AUTHORIZER_ROLE, signer)) revert UnauthorizedSigner();
        
        usedVouchers[orderId] = true;
        if (usdc.balanceOf(address(this)) < usdcOut) revert LiquidityShortfall();
        usdc.safeTransfer(player, usdcOut);
        emit ChipsRedeemed(player, chips, usdcOut, orderId, msg.sender, fid);
    }

    /**
     * @notice Helper function to expose _hashTypedDataV4 for testing purposes.
     * @param structHash The hash of the struct to be signed.
     * @return digest The EIP-712 digest.
     */
    function hashTypedDataV4(bytes32 structHash) external view returns (bytes32 digest) {
        return _hashTypedDataV4(structHash);
    }
}
