/**
 * Grant Authorizer Role Script
 * 
 * This script grants the AUTHORIZER_ROLE to a specified address.
 * Only the contract owner can grant this role.
 * 
 * Usage:
 * 1. Set environment variables:
 *    export RPC_URL="https://base-sepolia.g.alchemy.com/v2/YOUR_API_KEY"
 *    export OWNER_PRIVATE_KEY="0xOwnerPrivateKeyHere" // Must be contract owner
 *    export AUTHORIZER_ADDRESS="0xAuthorizerAddressHere" // Address to grant role to
 * 
 * 2. Run the script:
 *    npx tsx scripts/grant-authorizer-role.ts
 */

import { createPublicClient, createWalletClient, http, formatUnits, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import * as dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Contract addresses from deployment
const GATEWAY_ADDRESS = "0xEA0cE291A9d2c54E15B2BAE5CaAc95226Ce8f05B";

// Configuration - set these environment variables or modify directly
const RPC_URL = "https://base-sepolia.g.alchemy.com/v2/E4-Xo4ab6uLc93t9NEezCFe2qW04MbBS";
const OWNER_PRIVATE_KEY = process.env.OWNER_PRIVATE_KEY;
const AUTHORIZER_ADDRESS = process.env.AUTHORIZER_ADDRESS;

// Contract ABIs
const GATEWAY_ABI = [
  {
    "inputs": [{"name": "role", "type": "bytes32"}, {"name": "account", "type": "address"}],
    "name": "grantRole",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [{"name": "role", "type": "bytes32"}, {"name": "account", "type": "address"}],
    "name": "hasRole",
    "outputs": [{"name": "", "type": "bool"}],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "owner",
    "outputs": [{"name": "", "type": "address"}],
    "stateMutability": "view",
    "type": "function"
  }
] as const;

async function main() {
  console.log("🔑 Starting Grant Authorizer Role Script\n");

  // Validate configuration
  if (!OWNER_PRIVATE_KEY) {
    console.error("❌ OWNER_PRIVATE_KEY environment variable is required!");
    console.error("💡 Set it with: export OWNER_PRIVATE_KEY=\"0xYourOwnerKey\"");
    console.error("🔑 The owner must be the contract owner");
    process.exit(1);
  }

  if (!AUTHORIZER_ADDRESS) {
    console.error("❌ AUTHORIZER_ADDRESS environment variable is required!");
    console.error("💡 Set it with: export AUTHORIZER_ADDRESS=\"0xAuthorizerAddress\"");
    process.exit(1);
  }

  // Create account from private key
  const ownerAccount = privateKeyToAccount(OWNER_PRIVATE_KEY as `0x${string}`);

  // Create clients
  const publicClient = createPublicClient({
    chain: baseSepolia,
    transport: http(RPC_URL),
  });

  const walletClient = createWalletClient({
    account: ownerAccount,
    chain: baseSepolia,
    transport: http(RPC_URL),
  });

  console.log(`👑 Owner Wallet: ${ownerAccount.address}`);
  console.log(`🔑 Authorizer Address: ${AUTHORIZER_ADDRESS}`);
  console.log(`🔗 Gateway: ${GATEWAY_ADDRESS}`);
  console.log(`🌐 RPC: ${RPC_URL}\n`);

  // Check ETH balance
  const ethBalance = await publicClient.getBalance({ address: ownerAccount.address });
  console.log(`⛽ Owner ETH balance: ${formatUnits(ethBalance, 18)} ETH`);

  if (ethBalance < parseUnits("0.001", 18)) {
    console.error("❌ Owner has insufficient ETH balance for gas fees!");
    console.error("💡 You need at least 0.001 ETH on Base Sepolia to pay for gas fees.");
    process.exit(1);
  }

  // Check if owner is actually the contract owner
  const contractOwner = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "owner"
  });

  console.log(`🏗️  Contract Owner: ${contractOwner}`);

  if (contractOwner.toLowerCase() !== ownerAccount.address.toLowerCase()) {
    console.error("❌ Owner wallet is not the contract owner!");
    console.error(`💡 Contract owner is: ${contractOwner}`);
    console.error(`💡 Your wallet is: ${ownerAccount.address}`);
    process.exit(1);
  }

  // Check if authorizer already has the role
  const AUTHORIZER_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000"; // This should be the actual role hash
  const hasRole = await publicClient.readContract({
    address: GATEWAY_ADDRESS,
    abi: GATEWAY_ABI,
    functionName: "hasRole",
    args: [AUTHORIZER_ROLE, AUTHORIZER_ADDRESS as `0x${string}`]
  });

  if (hasRole) {
    console.log(`✅ ${AUTHORIZER_ADDRESS} already has AUTHORIZER_ROLE`);
    return;
  }

  // Grant the role
  console.log(`\n🔐 Granting AUTHORIZER_ROLE to ${AUTHORIZER_ADDRESS}...`);
  
  try {
    const grantTx = await walletClient.writeContract({
      address: GATEWAY_ADDRESS,
      abi: GATEWAY_ABI,
      functionName: "grantRole",
      args: [AUTHORIZER_ROLE, AUTHORIZER_ADDRESS as `0x${string}`]
    });

    console.log(`📝 Transaction hash: ${grantTx}`);
    console.log(`⏳ Waiting for confirmation...`);

    const receipt = await publicClient.waitForTransactionReceipt({ hash: grantTx });
    console.log(`✅ Transaction confirmed in block ${receipt.blockNumber}`);

    // Verify the role was granted
    const hasRoleAfter = await publicClient.readContract({
      address: GATEWAY_ADDRESS,
      abi: GATEWAY_ABI,
      functionName: "hasRole",
      args: [AUTHORIZER_ROLE, AUTHORIZER_ADDRESS as `0x${string}`]
    });

    if (hasRoleAfter) {
      console.log(`\n🎉 Success! ${AUTHORIZER_ADDRESS} now has AUTHORIZER_ROLE`);
      console.log(`🔑 You can now use this address to sign redemption vouchers`);
    } else {
      console.error(`❌ Role grant failed - ${AUTHORIZER_ADDRESS} does not have AUTHORIZER_ROLE`);
    }

  } catch (error) {
    console.error("❌ Role grant failed:", error);
    console.error("\n💡 Possible issues:");
    console.error("   - Not the contract owner");
    console.error("   - Invalid authorizer address");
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