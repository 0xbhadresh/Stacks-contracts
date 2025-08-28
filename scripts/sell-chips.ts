/**
 * Chip Sell Script
 * 
 * This script demonstrates how to sell chips back to USDC using the voucher-based redemption.
 * Note: This requires a signed voucher from an AUTHORIZER_ROLE address.
 * 
 * Usage:
 * 1. Set environment variables:
 *    export RPC_URL="https://base-sepolia.g.alchemy.com/v2/YOUR_API_KEY"
 *    export PRIVATE_KEY="0xYourPrivateKeyHere"
 * 
 * 2. Run the script:
 *    npx tsx scripts/sell-chips.ts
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
const RPC_URL = process.env.BASE_SEPOLIA_RPC_URL;
const PRIVATE_KEY = process.env.BASE_SEPOLIA_PRIVATE_KEY;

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

async function main() {
  console.log("🎰 Starting Chip Sell Script\n");

  // Validate configuration
  if (!PRIVATE_KEY) {
    throw new Error("PRIVATE_KEY environment variable is required");
  }

  // Create account from private key
  const account = privateKeyToAccount(PRIVATE_KEY as `0x${string}`);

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

  console.log(`📱 Wallet: ${account.address}`);
  console.log(`🔗 Gateway: ${GATEWAY_ADDRESS}`);
  console.log(`💰 USDC: ${MOCK_USDC_ADDRESS}`);
  console.log(`🌐 RPC: ${RPC_URL}\n`);

  // Check ETH balance first
  const ethBalance = await publicClient.getBalance({ address: account.address });
  console.log(`⛽ ETH balance: ${formatUnits(ethBalance, 18)} ETH`);

  if (ethBalance < parseUnits("0.001", 18)) {
    console.error("❌ Insufficient ETH balance for gas fees!");
    console.error("💡 You need at least 0.001 ETH on Base Sepolia to pay for gas fees.");
    console.error("🌊 Get testnet ETH from: https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet");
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
  const chipsToSell = 5000n; // 5000 chips
  console.log(`\n📊 Getting quote for selling ${chipsToSell} chips...`);
  
  const usdcOut = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "quoteUSDCForChips",
    args: [chipsToSell]
  });

  console.log(`🎰 Chips to sell: ${chipsToSell} chips`);
  console.log(`💵 USDC to receive: ${formatUnits(usdcOut, 6)} USDC`);

  // Step 2: Demonstrate voucher redemption (requires AUTHORIZER_ROLE signature)
  console.log("\n🔐 Voucher-based Redemption");
  console.log("⚠️  This requires a signed voucher from an AUTHORIZER_ROLE address");
  console.log("📝 In a real scenario, you would:");
  console.log("   1. Request a redemption voucher from your backend");
  console.log("   2. Backend signs the voucher with AUTHORIZER_ROLE key");
  console.log("   3. Call redeemWithVoucher with the signature");
  
  // Example voucher parameters (these would come from your backend)
  const orderId = `0x${Date.now().toString(16).padStart(64, "0")}` as `0x${string}`;
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600); // 1 hour from now
  const fid = 12345n;

  console.log(`\n📋 Example voucher parameters:`);
  console.log(`   - Player: ${account.address}`);
  console.log(`   - Chips: ${chipsToSell}`);
  console.log(`   - USDC Out: ${formatUnits(usdcOut, 6)} USDC`);
  console.log(`   - Order ID: ${orderId}`);
  console.log(`   - Deadline: ${deadline} (${new Date(Number(deadline) * 1000).toISOString()})`);
  console.log(`   - FID: ${fid}`);

  // Step 3: Show the EIP-712 data structure that needs to be signed
  console.log(`\n🔏 EIP-712 Data Structure (for AUTHORIZER_ROLE to sign):`);
  console.log(`Domain:`);
  console.log(`  - name: "USDCChipsGateway"`);
  console.log(`  - version: "3"`);
  console.log(`  - chainId: ${baseSepolia.id}`);
  console.log(`  - verifyingContract: ${GATEWAY_ADDRESS}`);
  console.log(`\nMessage:`);
  console.log(`  - player: ${account.address}`);
  console.log(`  - chips: ${chipsToSell}`);
  console.log(`  - usdcOut: ${usdcOut}`);
  console.log(`  - orderId: ${orderId}`);
  console.log(`  - deadline: ${deadline}`);
  console.log(`  - fid: ${fid}`);

  // Step 4: Demonstrate the redemption call (commented out since we don't have a signature)
  console.log(`\n🚀 Redemption Call (commented out - requires signature):`);
  console.log(`\`\`\`typescript`);
  console.log(`const signature = "0x..."; // From AUTHORIZER_ROLE`);
  console.log(`await walletClient.writeContract({`);
  console.log(`  address: GATEWAY_ADDRESS,`);
  console.log(`  abi: GATEWAY_ABI,`);
  console.log(`  functionName: "redeemWithVoucher",`);
  console.log(`  args: [account.address, chipsToSell, usdcOut, orderId, deadline, signature, fid]`);
  console.log(`});`);
  console.log(`\`\`\``);

  console.log(`\n💡 To implement this in production:`);
  console.log(`   1. Create a backend API that handles redemption requests`);
  console.log(`   2. Backend validates the request and user's chip balance`);
  console.log(`   3. Backend signs the voucher with AUTHORIZER_ROLE private key`);
  console.log(`   4. Frontend calls redeemWithVoucher with the signature`);
  console.log(`   5. Backend debits the user's chip balance from the database`);

  console.log(`\n🎉 Script completed!`);
  console.log(`📚 Check the contract documentation for more details on voucher redemption.`);
}

main().catch((error) => {
  console.error("❌ Script failed:", error);
  process.exit(1);
}); 