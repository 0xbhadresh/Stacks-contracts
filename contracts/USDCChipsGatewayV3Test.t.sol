// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "./USDCChipsGatewayV3.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "./MockUSDC.sol";



/// -----------------------------------------------------------------------
/// Test Contract
/// -----------------------------------------------------------------------
contract USDCChipsGatewayV3Test is Test {
    MockUSDC usdc;
    USDCChipsGatewayV3 gateway;

    address owner = address(this);
    address redeemer = address(0xBEEF);
    address testPlayer = address(0xABCD);

    // Authorizer signer (for voucher signing)
    uint256 authorizerPrivateKey;
    address authorizer;

    function setUp() public {
        // Deploy mock USDC
        usdc = new MockUSDC();

        // Assign an authorizer signer
        authorizerPrivateKey = 0xA11CE;
        authorizer = vm.addr(authorizerPrivateKey);

        // Deploy gateway
        gateway = new USDCChipsGatewayV3(address(usdc), 100, address(this), redeemer, authorizer);


        // Fund testPlayer with 1,000 USDC
        usdc.mint(testPlayer, 1000 * 1e6);
    }

    // --------------------------------------------------------------------
    // BUY TESTS
    // --------------------------------------------------------------------

    function testBuyChipsExactAmount() public {
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 100 * 1e6);
        vm.expectEmit(true, true, false, true);
        emit USDCChipsGatewayV3.ChipsPurchased(testPlayer, 100 * 1e6, 0, 100 * 100, bytes32("ORDER1"), 12345);
        gateway.buyChips(100 * 1e6, bytes32("ORDER1"), 12345);
        vm.stopPrank();

        assertEq(usdc.balanceOf(address(gateway)), 100 * 1e6);
    }

    function testBuyChipsWithoutApprovalReverts() public {
        vm.startPrank(testPlayer);
        vm.expectRevert();
        gateway.buyChips(10 * 1e6, bytes32("ORDER2"), 12345);
    }

    function testBuyChipsZeroAmountReverts() public {
        vm.startPrank(testPlayer);
        vm.expectRevert();
        gateway.buyChips(0, bytes32("ORDER3"), 12345);
    }

    // --------------------------------------------------------------------
    // REDEEM BACKEND TESTS
    // --------------------------------------------------------------------

    function testRedeemChipsByBackend() public {
        // Buy
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 50 * 1e6);
        gateway.buyChips(50 * 1e6, bytes32("ORDER4"), 12345);
        vm.stopPrank();

        // Redeem
        vm.startPrank(redeemer);
        uint256 before = usdc.balanceOf(testPlayer);
        gateway.redeemChipsForUSDC(testPlayer, 5000, bytes32("ORDER4-REDEEM"), 12345);
        vm.stopPrank();

        uint256 afterBal = usdc.balanceOf(testPlayer);
        assertEq(afterBal - before, 50 * 1e6);
    }

    function testRedeemUnauthorizedCallerReverts() public {
        vm.expectRevert();
        gateway.redeemChipsForUSDC(testPlayer, 1000, bytes32("ORDER5"), 12345);
    }

    function testRedeemFailsWhenNoLiquidity() public {
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 10 * 1e6);
        gateway.buyChips(10 * 1e6, bytes32("ORDER6"), 12345);
        vm.stopPrank();

        // Withdraw all liquidity
        gateway.withdrawUSDC(owner, 10 * 1e6);

        vm.startPrank(redeemer);
        vm.expectRevert();
        gateway.redeemChipsForUSDC(testPlayer, 1000, bytes32("ORDER6-REDEEM"), 12345);
        vm.stopPrank();
    }

    // --------------------------------------------------------------------
    // VOUCHER REDEEM TESTS (EIP-712)
    // --------------------------------------------------------------------

    function _signVoucher(
        address playerAddr,
        uint256 chips,
        uint256 usdcOut,
        bytes32 orderId,
        uint256 deadline,
        uint256 fid
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(abi.encode(
            gateway.REDEEM_TYPEHASH(),
            playerAddr,
            chips,
            usdcOut,
            orderId,
            deadline,
            fid
        ));
        bytes32 digest = gateway.hashTypedDataV4(structHash);
        
        (uint8 v_, bytes32 r, bytes32 s) = vm.sign(authorizerPrivateKey, digest);
        return abi.encodePacked(r, s, v_);
    }

    function testRedeemWithValidVoucher() public {
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 20 * 1e6);
        gateway.buyChips(20 * 1e6, bytes32("ORDER7"), 12345);
        vm.stopPrank();

        uint256 deadline = block.timestamp + 1 hours;
        uint256 usdcOut = gateway.quoteUSDCForChips(2000);
        bytes memory sig = _signVoucher(testPlayer, 2000, usdcOut, bytes32("ORDER7-V"), deadline, 12345);

        uint256 before = usdc.balanceOf(testPlayer);

        gateway.redeemWithVoucher(testPlayer, 2000, usdcOut, bytes32("ORDER7-V"), deadline, sig, 12345);

        uint256 afterBal = usdc.balanceOf(testPlayer);
        assertEq(afterBal - before, usdcOut);
    }

    function testRedeemWithInvalidSignerFails() public {
        bytes memory sig = hex"1234";
        uint256 usdcOut = gateway.quoteUSDCForChips(1000);
        vm.expectRevert();
        gateway.redeemWithVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER8"), block.timestamp + 1 hours, sig, 12345);
    }

    function testRedeemWithExpiredVoucherFails() public {
        uint256 deadline = block.timestamp - 1; // already expired
        uint256 usdcOut = gateway.quoteUSDCForChips(1000);
        bytes memory sig = _signVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER9"), deadline, 12345);

        vm.expectRevert();
        gateway.redeemWithVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER9"), deadline, sig, 12345);
    }

    function testRedeemWithReplayFails() public {
        // First, buy some chips to have liquidity
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 100 * 1e6);
        gateway.buyChips(100 * 1e6, bytes32("ORDER10"), 12345);
        vm.stopPrank();

        uint256 deadline = block.timestamp + 1 hours;
        uint256 usdcOut = gateway.quoteUSDCForChips(1000);
        bytes memory sig = _signVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER10"), deadline, 12345);

        // First redemption should succeed
        gateway.redeemWithVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER10"), deadline, sig, 12345);

        // Second redemption should fail due to replay protection
        vm.expectRevert();
        gateway.redeemWithVoucher(testPlayer, 1000, usdcOut, bytes32("ORDER10"), deadline, sig, 12345);
    }

    // --------------------------------------------------------------------
    // PAUSE TESTS
    // --------------------------------------------------------------------

    function testOwnerCanPauseAndUnpause() public {
        gateway.pause();
        assertTrue(gateway.paused());
        gateway.unpause();
        assertFalse(gateway.paused());
    }

    function testNonOwnerCannotPause() public {
        vm.prank(testPlayer);
        vm.expectRevert();
        gateway.pause();
    }

    function testBuyFailsWhenPaused() public {
        gateway.pause();
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 10 * 1e6);
        vm.expectRevert();
        gateway.buyChips(10 * 1e6, bytes32("ORDER11"), 12345);
    }

    // --------------------------------------------------------------------
    // ROLE TESTS
    // --------------------------------------------------------------------

    function testOwnerCanGrantAndRevokeRoles() public {
        gateway.grantRole(gateway.REDEEMER_ROLE(), testPlayer);
        assertTrue(gateway.hasRole(gateway.REDEEMER_ROLE(), testPlayer));

        gateway.revokeRole(gateway.REDEEMER_ROLE(), testPlayer);
        assertFalse(gateway.hasRole(gateway.REDEEMER_ROLE(), testPlayer));
    }

    function testNonAdminCannotGrantRoles() public {
        // Check that testPlayer doesn't already have the role
        assertFalse(gateway.hasRole(gateway.REDEEMER_ROLE(), testPlayer));
        // Check that testPlayer doesn't have DEFAULT_ADMIN_ROLE
        assertFalse(gateway.hasRole(gateway.DEFAULT_ADMIN_ROLE(), testPlayer));
        
        // Try to grant role as non-admin - should revert
        vm.startPrank(testPlayer);
        // Check if the function actually reverts
        bool success = false;
        try gateway.grantRole(gateway.REDEEMER_ROLE(), testPlayer) {
            success = true;
        } catch {
            success = false;
        }
        vm.stopPrank();
        
        // Assert that the function call failed (reverted)
        assertFalse(success);
    }

    // --------------------------------------------------------------------
    // WITHDRAW TESTS
    // --------------------------------------------------------------------

    function testOwnerCanWithdraw() public {
        vm.startPrank(testPlayer);
        usdc.approve(address(gateway), 10 * 1e6);
        gateway.buyChips(10 * 1e6, bytes32("ORDER12"), 12345);
        vm.stopPrank();

        uint256 before = usdc.balanceOf(owner);
        gateway.withdrawUSDC(owner, 10 * 1e6);
        uint256 afterBal = usdc.balanceOf(owner);

        assertEq(afterBal - before, 10 * 1e6);
    }

    function testNonOwnerCannotWithdraw() public {
        vm.prank(testPlayer);
        vm.expectRevert();
        gateway.withdrawUSDC(testPlayer, 10 * 1e6);
    }

    // --------------------------------------------------------------------
    // CONSTRUCTOR
    // --------------------------------------------------------------------

    function testConstructorSetsParams() public view {
        assertEq(address(gateway.usdc()), address(usdc));
        assertEq(gateway.chipsPerUSDC(), 100);
        assertTrue(gateway.hasRole(gateway.REDEEMER_ROLE(), redeemer));
        assertEq(gateway.owner(), owner);
    }
}
