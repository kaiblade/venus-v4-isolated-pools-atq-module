import fetch from "node-fetch";
import { ContractTag, ITagService } from "atq-types";

const SUBGRAPH_URLS: Record<string, { decentralized: string }> = {
  // All endpoints below correspond to the official venus protocol's subgraphs on https://docs-v4.venus.io/services/subgraphs.
  
  // Ethereum Mainnet
  "1": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/QmdRAV4dGT7nwNFnBCBJv323vxxiZrFPHNs6fArtroQb91",
  },
  // Arbitrum One
  "42161": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/QmR65M75fibRfgkTmM5nSCBchJcJDUPwMt8a3BLMffw736",
  },
  // zkSync
  "324": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/Qmd3cebP8qSVrRHsgeukW2DkMo1AZocjkgibmToWkrpg93",
  },
  // Optimism
  "10": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/QmZCPnpJBSYuFgWhLAEyTkYmi4T9oi5yBrwykdyYqms17C",
  },
  // BSC
  "56": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/QmfVBgxV6GYf48UZAeri8dcJQ3a18GfYxL5djMbyWN1yVP",
  },
  // Base
  "8453": {
    decentralized:
      "https://gateway-arbitrum.network.thegraph.com/api/[api-key]/deployments/id/QmbU1et6jS3dWHb6nYYwktHZAeEe5BcWvFBLvMDYiXgXGH",
  },
};

const PROTOCOL_NETWORKS: Record<string, { network: string }> = {
  "1": {
    network:
      "Ethereum",
  },
  "42161": {
    network:
      "Arbitrum One",
  },
  "324": {
    network:
      "zkSync",
  },
  "130": {
    network:
      "Unichain",
  },
  "10": {
    network:
      "Optimism",
  },
  "8453": {
    network:
      "Base",
  },
  "56": {
    network:
      "BSC",
  }
};


interface Pool {
  id: string;
  name: string;
}

interface GraphQLData {
  pools: Pool[];
}

interface GraphQLResponse {
  data?: GraphQLData;
  errors?: { message: string }[];
}

// defining headers for query
const headers: Record<string, string> = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

const GET_POOLS_QUERY = `
  query Getpools($lastId: Bytes!) {
    pools(
      first: 1000,
      orderBy: id,
      orderDirection: asc,
      where: { id_gt: $lastId }
    ) {
      id
      name
    }
  }
`;

function isError(e: unknown): e is Error {
  return (
    typeof e === "object" &&
    e !== null &&
    "message" in e &&
    typeof (e as Error).message === "string"
  );
}

const camelCaseToSpaced = (input: string): string => {
  // This regular expression finds all occurrences where a lowercase letter or a number is directly followed by an uppercase letter and inserts a space between them.
  return input.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
};

async function fetchData(
  subgraphUrl: string,
  lastId: string
): Promise<Pool[]> {
  const response = await fetch(subgraphUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({
      query: GET_POOLS_QUERY,
      variables: { lastId },
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`);
  }

  const result = (await response.json()) as GraphQLResponse;
  if (result.errors) {
    console.error(`GraphQL query failed with ${result.errors.length} error(s)`);
    throw new Error(
      "GraphQL query failed - check network connectivity and API key"
    );
  }
  if (!result.data || !result.data.pools) {
    throw new Error("No pools data found.");
  }
  return result.data.pools;
}

function prepareUrl(chainId: string, apiKey: string): string {
  const urls = SUBGRAPH_URLS[chainId];
  if (!urls || isNaN(Number(chainId))) {
    const supportedChainIds = Object.keys(SUBGRAPH_URLS).join(", ");

    throw new Error(
      `Unsupported or invalid Chain ID provided: ${chainId}. Only the following values are accepted: ${supportedChainIds}`
    );
  }
  return urls.decentralized.replace("[api-key]", encodeURIComponent(apiKey));
}

function truncateString(text: string, maxLength: number) {
  if (text.length > maxLength) {
    return text.substring(0, maxLength - 3) + "..."; // Subtract 3 for the ellipsis
  }
  return text;
}

function containsHtmlOrMarkdown(text: string): boolean {
  // Enhanced security validation
  const patterns = [
    /<[^>]+>/, // HTML tags
    /javascript:/i, // JavaScript protocol
    /data:/i, // Data protocol
    /vbscript:/i, // VBScript protocol
    /on\w+\s*=/i, // Event handlers (onclick, onload, etc.)
    /<script/i, // Script tags
    /&\w+;/, // HTML entities
    /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/, // Control characters
  ];

  return patterns.some((pattern) => pattern.test(text));
}

function isValidAddress(address: string): boolean {
  // Ethereum address validation: 42 chars, starts with 0x, hex only
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

// Local helper function used by returnTags
function transformpoolsToTags(
  chainId: string,
  pools: Pool[]
): ContractTag[] {
  const validpools: Pool[] = [];

  pools.forEach((pool) => {
    const poolNameInvalid =
      containsHtmlOrMarkdown(pool.name) || !pool.name;

    const addressInvalid = !isValidAddress(pool.id);

    if (
      poolNameInvalid ||
      addressInvalid
    ) {
      console.log(
        `pool rejected due to invalid content. pool ID: ${pool.id?.substring(
          0,
          10
        )}...`
      );
    } else {
      validpools.push(pool);
    }
  });

  return validpools.map((pool) => {
    // Public Name Tag must be at most 50 characters; we reserve 7 chars for " pool" 
    
    const maxpoolNameLength = 45;
    const truncatedpoolName = truncateString(pool.name, maxpoolNameLength);
    const poolName = pool.name.replace("pool", "").trim();

  
    return {
      "Contract Address": `eip155:${chainId}:${pool.id}`,
      "Public Name Tag": `${truncatedpoolName} pool`,
      "Project Name": "Venus Protocol",
      "UI/Website Link": "https://venus.io/",
      "Public Note":  `The Venus v4 ${poolName} isolated pool on ${PROTOCOL_NETWORKS[chainId].network} network`
    };

  });
  
}

// The main logic for this module
class TagService implements ITagService {
  // Using an arrow function for returnTags
  returnTags = async (
    chainId: string,
    apiKey: string
  ): Promise<ContractTag[]> => {
    // For Bytes-based IDs we must start with a valid minimal value (zero address)
    let lastId: string = "0x0000000000000000000000000000000000000000";
    let allTags: ContractTag[] = [];
    let isMore = true;

    const url = prepareUrl(chainId, apiKey);

    while (isMore) {
      try {
        const pools = await fetchData(url, lastId);
        allTags.push(...transformpoolsToTags(chainId, pools));

        isMore = pools.length === 1000;
        if (isMore) {
          lastId = pools[pools.length - 1].id;
        }
      } catch (error) {
        if (isError(error)) {
          console.error(`An error occurred: ${error.message}`);
          throw new Error(`Failed fetching data: ${error}`); // Propagate a new error with more context
        } else {
          console.error("An unknown error occurred.");
          throw new Error(
            "An unknown error occurred during fetch operation."
          ); // Throw with a generic error message if the error type is unknown
        }
      }
    }
    return allTags;
  };
}

// Creating an instance of TagService
const tagService = new TagService();

// Exporting the returnTags method directly
export const returnTags = tagService.returnTags;
