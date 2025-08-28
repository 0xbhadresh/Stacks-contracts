/**
 * Complete Chip Sell Script with Authorization
 * 
 * This script demonstrates the complete process of selling chips back to USDC using voucher-based redemption.
 * It includes EIP-712 signing and actual redemption execution.
 * 
 * Usage:
 * 1. Set environment variables:
 *    export RPC_URL="https://base-sepolia.g.alchemy.com/v2/YOUR_API_KEY"
 *    export PRIVATE_KEY="0xYourPrivateKeyHere"
 *    export AUTHORIZER_PRIVATE_KEY="0xAuthorizerPrivateKeyHere" // Must have AUTHORIZER_ROLE
 * 
 * 2. Run the script:
 *    npx tsx scripts/sell-chips-complete.ts
 */

import { createPublicClient, createWalletClient, http, parseUnits, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Contract addresses from deployment
const MOCK_USDC_ADDRESS = "0x9BA39a1E3FeCD19a207688e8B00EA99b0CE8c390";
const GATEWAY_ADDRESS = "0xEA0cE291A9d2c54E15B2BAE5CaAc95226Ce8f05B";

// Configuration - set these environment variables or modify directly
const RPC_URL = "https://base-sepolia.g.alchemy.com/v2/E4-Xo4ab6uLc93t9NEezCFe2qW04MbBS";
const PRIVATE_KEY = process.env.BASE_SEPOLIA_PRIVATE_KEY;
// 
const AUTHORIZER_PRIVATE_KEY = process.env.BASE_SEPOLIA_PRIVATE_KEY;

// Contract ABIs
const USDC_ABI = [
  {
    "inputs": [{"name": "account", "type": "address"}],
    "name": "balanceOf",
    "outputs": [{"name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

const GATEWAY_ABI = [
  {
    "inputs": [{"name": "chipAmount", "type": "uint256"}],
    "name": "quoteUSDCForChips",
    "outputs": [{"name": "usdcOut", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "chipsPerUSDC",
    "outputs": [{"name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {"name": "player", "type": "address"},
      {"name": "chips", "type": "uint256"},
      {"name": "usdcOut", "type": "uint256"},
      {"name": "orderId", "type": "bytes32"},
      {"name": "deadline", "type": "uint256"},
      {"name": "signature", "type": "bytes"},
      {"name": "fid", "type": "uint256"}
    ],
    "name": "redeemWithVoucher",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"name": "structHash", "type": "bytes32"}],
    "name": "hashTypedDataV4",
    "outputs": [{"name": "digest", "type": "bytes32"}],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

// EIP-712 types for voucher signing
const REDEEM_TYPES = {
  Redeem: [
    { name: 'player', type: 'address' },
    { name: 'chips', type: 'uint256' },
    { name: 'usdcOut', type: 'uint256' },
    { name: 'orderId', type: 'bytes32' },
    { name: 'deadline', type: 'uint256' },
    { name: 'fid', type: 'uint256' }
  ]
} as const;

// Helper function to sign EIP-712 data
async function signVoucher(
  walletClient: any,
  authorizerAccount: any,
  voucherMessage: any
): Promise<string> {
  const signature = await walletClient.signTypedData({
    account: authorizerAccount,
    domain: {
      name: 'USDCChipsGateway',
      version: '3',
      chainId: baseSepolia.id,
      verifyingContract: GATEWAY_ADDRESS
    },
    types: REDEEM_TYPES,
    primaryType: 'Redeem',
    message: voucherMessage
  });
  
  return signature;
}

async function main() {
  console.log("🎰 Starting Complete Chip Sell Script with Authorization\n");

  // Validate configuration
  if (!PRIVATE_KEY) {
    throw new Error("PRIVATE_KEY environment variable is required");
  }

  if (!AUTHORIZER_PRIVATE_KEY) {
    console.error("❌ AUTHORIZER_PRIVATE_KEY environment variable is required!");
    console.error("💡 Set it with: export AUTHORIZER_PRIVATE_KEY=\"0xYourAuthorizerKey\"");
    console.error("🔑 The authorizer must have AUTHORIZER_ROLE on the contract");
    process.exit(1);
  }

  // Create accounts from private keys
  const account = privateKeyToAccount(PRIVATE_KEY as `0x${string}`);
  const authorizerAccount = privateKeyToAccount(AUTHORIZER_PRIVATE_KEY as `0x${string}`);

  // Create clients
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(RPC_URL),
  });

  const walletClient = createWalletClient({
    account,
    chain: baseSepolia,
    transport: http(RPC_URL),
  });

  const authorizerWalletClient = createWalletClient({
    account: authorizerAccount,
    chain: baseSepolia,
    transport: http(RPC_URL),
  });

  console.log(`📱 Player Wallet: ${account.address}`);
  console.log(`🔑 Authorizer Wallet: ${authorizerAccount.address}`);
  console.log(`🔗 Gateway: ${GATEWAY_ADDRESS}`);
  console.log(`💰 USDC: ${MOCK_USDC_ADDRESS}`);
  console.log(`🌐 RPC: ${RPC_URL}\n`);

  // Check ETH balances
  const playerEthBalance = await publicClient.getBalance({ address: account.address });
  const authorizerEthBalance = await publicClient.getBalance({ address: authorizerAccount.address });
  
  console.log(`⛽ Player ETH balance: ${formatUnits(playerEthBalance, 18)} ETH`);
  console.log(`⛽ Authorizer ETH balance: ${formatUnits(authorizerEthBalance, 18)} ETH`);

  if (playerEthBalance < parseUnits("0.001", 18)) {
    console.error("❌ Player has insufficient ETH balance for gas fees!");
    console.error("💡 You need at least 0.001 ETH on Base Sepolia to pay for gas fees.");
    console.error("🌊 Get testnet ETH from: https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet");
    process.exit(1);
  }

  if (authorizerEthBalance < parseUnits("0.001", 18)) {
    console.error("❌ Authorizer has insufficient ETH balance for signing!");
    console.error("💡 Authorizer needs at least 0.001 ETH for signing operations.");
    process.exit(1);
  }

  // Get current contract state
  const chipsPerUSDC = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "chipsPerUSDC"
  });

  console.log(`🎰 Rate: ${chipsPerUSDC} chips per 1 USDC`);
  console.log(`💱 1 chip = ${formatUnits(parseUnits("1", 6) / chipsPerUSDC, 6)} USDC\n`);

  // Check initial USDC balance
  const initialBalance = await publicClient.readContract({
    address: MOCK_USDC_ADDRESS,
    abi: USDC_ABI,
    functionName: "balanceOf",
    args: [account.address]
  });

  console.log(`💰 Initial USDC balance: ${formatUnits(initialBalance, 6)} USDC`);

  // Step 1: Get quote for selling chips
  const chipsToSell = 1000n; // 5000 chips
  console.log(`\n📊 Getting quote for selling ${chipsToSell} chips...`);
  
  const usdcOut = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "quoteUSDCForChips",
    args: [chipsToSell]
  });

  console.log(`🎰 Chips to sell: ${chipsToSell} chips`);
  console.log(`💵 USDC to receive: ${formatUnits(usdcOut, 6)} USDC`);

  // Step 2: Create voucher parameters
  const orderId = `0x${Date.now().toString(16).padStart(64, "0")}` as `0x${string}`;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600); // 1 hour from now
  const fid = 12345n;

  console.log(`\n📋 Creating voucher parameters:`);
  console.log(`   - Player: ${account.address}`);
  console.log(`   - Chips: ${chipsToSell}`);
  console.log(`   - USDC Out: ${formatUnits(usdcOut, 6)} USDC`);
  console.log(`   - Order ID: ${orderId}`);
  console.log(`   - Deadline: ${deadline} (${new Date(Number(deadline) * 1000).toISOString()})`);
  console.log(`   - FID: ${fid}`);

  // Step 3: Create and sign the voucher
  console.log(`\n🔐 Creating and signing voucher...`);
  
  const voucherMessage = {
    player: account.address,
    chips: chipsToSell,
    usdcOut: usdcOut,
    orderId: orderId,
    deadline: deadline,
    fid: fid
  };

  try {
    const signature = await signVoucher(authorizerWalletClient, authorizerAccount, voucherMessage);
    console.log(`✅ Voucher signed successfully!`);
    console.log(`🔏 Signature: ${signature}`);

    // Step 4: Execute the redemption
    console.log(`\n🚀 Executing redemption...`);
    
    const redeemTx = await walletClient.writeContract({
      address: GATEWAY_ADDRESS,
      abi: GATEWAY_ABI,
      functionName: "redeemWithVoucher",
      args: [
        account.address as `0x${string}`,
        chipsToSell,
        usdcOut,
        orderId,
        deadline,
        signature as `0x${string}`,
        fid
      ]
    });

    console.log(`📝 Transaction hash: ${redeemTx}`);
    console.log(`⏳ Waiting for confirmation...`);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: redeemTx });
    console.log(`✅ Transaction confirmed in block ${receipt.blockNumber}`);

    // Step 5: Check final balance
    const finalBalance = await publicClient.readContract({
      address: MOCK_USDC_ADDRESS,
      abi: USDC_ABI,
      functionName: "balanceOf",
      args: [account.address]
    });

    console.log(`\n💰 Final USDC balance: ${formatUnits(finalBalance, 6)} USDC`);
    console.log(`📈 USDC gained: ${formatUnits(finalBalance - initialBalance, 6)} USDC`);

    console.log("\n🎉 Redemption Summary:");
    console.log(`   - Sold: ${chipsToSell} chips`);
    console.log(`   - Received: ${formatUnits(usdcOut, 6)} USDC`);
    console.log(`   - Order ID: ${orderId}`);
    console.log(`   - FID: ${fid}`);
    console.log(`   - Transaction: ${redeemTx}`);

  } catch (error) {
    console.error("❌ Operation failed:", error);
    console.error("\n💡 Possible issues:");
    console.error("   - Authorizer doesn't have AUTHORIZER_ROLE on the contract");
    console.error("   - Insufficient contract USDC balance");
    console.error("   - Voucher already used");
    console.error("   - Voucher expired");
    console.error("   - Invalid signature format");
    console.error("   - Network connectivity issues");
    
    if (error instanceof Error) {
      console.error(`\n🔍 Error details: ${error.message}`);
    }
  }
}

main().catch((error) => {
  console.error("❌ Script failed:", error);
  process.exit(1);
}); 