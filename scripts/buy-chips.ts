/**
 * Chip Purchase Script
 * 
 * Usage:
 * 1. Set environment variables:
 *    export RPC_URL="https://sepolia.base.org"
 *    export PRIVATE_KEY="0xYourPrivateKeyHere"
 * 
 * 2. Run the script:
 *    npx tsx scripts/buy-chips.ts
 * 
 * Or run with inline environment variables:
 *    RPC_URL="https://sepolia.base.org" PRIVATE_KEY="0xYourPrivateKeyHere" npx tsx scripts/buy-chips.ts
 */

import { createPublicClient, createWalletClient, http, parseUnits, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";


// Load environment variables
dotenv.config();

// Contract addresses from deployment
const MOCK_USDC_ADDRESS = "0x9BA39a1E3FeCD19a207688e8B00EA99b0CE8c390";
const GATEWAY_ADDRESS = "0xEA0cE291A9d2c54E15B2BAE5CaAc95226Ce8f05B";

// Contract ABIs
const USDC_ABI = [
  {
    "inputs": [{"name": "spender", "type": "address"}, {"name": "amount", "type": "uint256"}],
    "name": "approve",
    "outputs": [{"name": "", "type": "bool"}],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"name": "account", "type": "address"}],
    "name": "balanceOf",
    "outputs": [{"name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [{"name": "to", "type": "address"}, {"name": "amount", "type": "uint256"}],
    "name": "mint",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;

const GATEWAY_ABI = [
  {
    "inputs": [{"name": "usdcAmount", "type": "uint256"}, {"name": "orderId", "type": "bytes32"}, {"name": "fid", "type": "uint256"}],
    "name": "buyChips",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"name": "usdcAmount", "type": "uint256"}],
    "name": "quoteChipsForUSDC",
    "outputs": [{"name": "chipsOut", "type": "uint256"}, {"name": "feeUSDC", "type": "uint256"}],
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
    "inputs": [],
    "name": "buyFeeBps",
    "outputs": [{"name": "", "type": "uint256"}],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

// Configuration - set these environment variables or modify directly
const RPC_URL = process.env.BASE_SEPOLIA_RPC_URL;
const PRIVATE_KEY = process.env.BASE_SEPOLIA_PRIVATE_KEY; // Default Hardhat account

async function main() {
  console.log("🎰 Starting Chip Purchase Script\n");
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

  const buyFeeBps = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "buyFeeBps"
  });

  console.log(`🎰 Rate: ${chipsPerUSDC} chips per 1 USDC`);
  console.log(`💸 Fee: ${buyFeeBps} bps (${Number(buyFeeBps) / 100}%)\n`);

  // Check initial USDC balance
  const initialBalance = await publicClient.readContract({
    address: MOCK_USDC_ADDRESS,
    abi: USDC_ABI,
    functionName: "balanceOf",
    args: [account.address]
  });

  console.log(`💰 Initial USDC balance: ${formatUnits(initialBalance, 6)} USDC`);

  // Step 1: Mint USDC if needed
  const usdcToSpend = parseUnits("50", 6); // 50 USDC
  const requiredBalance = usdcToSpend + parseUnits("10", 6); // Add buffer for gas

  if (initialBalance < requiredBalance) {
    console.log("🪙 Minting USDC...");
    const mintAmount = parseUnits("100", 6);
    
    try {
      const mintTx = await walletClient.writeContract({
        address: MOCK_USDC_ADDRESS,
        abi: USDC_ABI,
        functionName: "mint",
        args: [account.address, mintAmount]
      });

      await publicClient.waitForTransactionReceipt({ hash: mintTx });
      console.log(`✅ Minted ${formatUnits(mintAmount, 6)} USDC`);
    } catch (error) {
      console.error("❌ Failed to mint USDC:", error);
      console.error("💡 Make sure you have enough ETH for gas fees and the contract allows minting");
      process.exit(1);
    }
  }

  // Step 2: Get quote
  console.log("\n📊 Getting quote...");
  const [chipsOut, feeUSDC] = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "quoteChipsForUSDC",
    args: [usdcToSpend]
  });

  console.log(`💵 USDC to spend: ${formatUnits(usdcToSpend, 6)} USDC`);
  console.log(`💸 Fee: ${formatUnits(feeUSDC, 6)} USDC`);
  console.log(`🎰 Chips to receive: ${chipsOut} chips`);

  // Step 3: Approve USDC spending
  console.log("\n🔐 Approving USDC...");
  const approveTx = await walletClient.writeContract({
    address: MOCK_USDC_ADDRESS,
    abi: USDC_ABI,
    functionName: "approve",
    args: [GATEWAY_ADDRESS, usdcToSpend]
  });

  await publicClient.waitForTransactionReceipt({ hash: approveTx });
  console.log("✅ USDC approved");

  // Step 4: Buy chips
  console.log("\n🛒 Buying chips...");
  const orderId = `0x${Date.now().toString(16).padStart(64, "0")}` as `0x${string}`; // Use timestamp as order ID
  const fid = 12345n; // Example Farcaster ID

  const buyTx = await walletClient.writeContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "buyChips",
    args: [usdcToSpend, orderId, fid]
  });

  await publicClient.waitForTransactionReceipt({ hash: buyTx });
  console.log("✅ Chips purchased successfully!");

  // Step 5: Check final balance
  const finalBalance = await publicClient.readContract({
    address: MOCK_USDC_ADDRESS,
    abi: USDC_ABI,
    functionName: "balanceOf",
    args: [account.address]
  });

  console.log(`\n💰 Final USDC balance: ${formatUnits(finalBalance, 6)} USDC`);
  console.log(`📉 USDC spent: ${formatUnits(initialBalance - finalBalance, 6)} USDC`);

  console.log("\n🎉 Purchase Summary:");
  console.log(`   - Spent: ${formatUnits(usdcToSpend, 6)} USDC`);
  console.log(`   - Fee: ${formatUnits(feeUSDC, 6)} USDC`);
  console.log(`   - Received: ${chipsOut} chips`);
  console.log(`   - Order ID: ${orderId}`);
  console.log(`   - FID: ${fid}`);
}

main().catch((error) => {
  console.error("❌ Script failed:", error);
  process.exit(1);
}); 