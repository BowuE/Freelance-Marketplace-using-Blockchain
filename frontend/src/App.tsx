import { useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract, parseEther } from "ethers";
import "./App.css";

type TaskStatus = "Open" | "In progress" | "Completed";
type UserRole = "Client" | "Freelancer";
type EscrowStatus =
  | "Created"
  | "Funded"
  | "Submitted"
  | "Released"
  | "Refunded";

type UserProfile = {
  walletAddress: string;
  username: string;
  roles: UserRole[];
  createdAt: string;
};

type Task = {
  id: number;
  title: string;
  description: string;
  budget: string;
  category: string;
  client: string;
  clientAddress: string;
  proposals: number;
  status: TaskStatus;
  createdAt: string;
};

type Application = {
  id: number;
  taskId: number;
  taskTitle: string;
  freelancer: string;
  freelancerAddress: string;
  message: string;
  status: "Pending";
  createdAt: string;
};

type Escrow = {
  id: number;
  contractEscrowId: number;
  task: string;
  taskId: number;
  clientAddress: string;
  freelancer: string;
  freelancerAddress: string;
  amount: string;
  status: EscrowStatus;
  createdAt: string;
  createTransactionHash?: string;
  fundTransactionHash?: string;
  submitTransactionHash?: string;
  releaseTransactionHash?: string;
  refundTransactionHash?: string;
};

type MarketplaceStorage = {
  users: UserProfile[];
  tasks: Task[];
  applications: Application[];
  escrows: Escrow[];
};

const STORAGE_KEY = "dfm_marketplace_v1";
const SEPOLIA_CHAIN_ID = 11155111n;
const ESCROW_CONTRACT_ADDRESS = "0xb15b928b8F7C46F7489c2A30C6E110f6532a2F72";

const EMPTY_STORAGE: MarketplaceStorage = {
  users: [],
  tasks: [],
  applications: [],
  escrows: [],
};

const ESCROW_CONTRACT_ABI = [
  "function createJobEscrow(uint256 jobId, address freelancer, uint256 amount) returns (uint256)",
  "function fundEscrow(uint256 escrowId) payable",
  "function markWorkSubmitted(uint256 escrowId)",
  "function releasePayment(uint256 escrowId)",
  "function refundClient(uint256 escrowId)",
  "function getEscrow(uint256 escrowId) view returns (uint256 id, uint256 jobId, address client, address freelancer, uint256 amount, uint8 status, bool exists)",
  "event EscrowCreated(uint256 indexed escrowId, uint256 indexed jobId, address indexed client, address freelancer, uint256 amount)",
  "event EscrowFunded(uint256 indexed escrowId, uint256 amount)",
  "event WorkSubmitted(uint256 indexed escrowId)",
  "event PaymentReleased(uint256 indexed escrowId, address indexed freelancer, uint256 amount)",
  "event ClientRefunded(uint256 indexed escrowId, address indexed client, uint256 amount)",
] as const;

function normalizeAddress(address: string) {
  return address.trim().toLowerCase();
}

function shortenAddress(address: string) {
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) {
    return error.message.toLowerCase();
  }

  return "";
}

function createLocalId() {
  const values = new Uint32Array(2);

  crypto.getRandomValues(values);

  return values[0] * 4_294_967_296 + values[1];
}

function readMarketplaceStorage(): MarketplaceStorage {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);

    if (!stored) {
      return EMPTY_STORAGE;
    }

    const parsed = JSON.parse(stored) as Partial<MarketplaceStorage>;

    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      applications: Array.isArray(parsed.applications)
        ? parsed.applications
        : [],
      escrows: Array.isArray(parsed.escrows) ? parsed.escrows : [],
    };
  } catch {
    return EMPTY_STORAGE;
  }
}

function App() {
  const [activePage, setActivePage] = useState("Marketplace");
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [users, setUsers] = useState<UserProfile[]>(
    () => readMarketplaceStorage().users,
  );
  const [tasks, setTasks] = useState<Task[]>(
    () => readMarketplaceStorage().tasks,
  );
  const [applications, setApplications] = useState<Application[]>(
    () => readMarketplaceStorage().applications,
  );
  const [escrows, setEscrows] = useState<Escrow[]>(
    () => readMarketplaceStorage().escrows,
  );

  const [userRole, setUserRole] = useState<UserRole>("Freelancer");
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileUsername, setProfileUsername] = useState("");
  const [profileRoles, setProfileRoles] = useState<UserRole[]>(["Freelancer"]);
  const [profileError, setProfileError] = useState("");

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [proposalMessage, setProposalMessage] = useState("");
  const [proposalError, setProposalError] = useState("");
  const [notice, setNotice] = useState("");

  const currentUser = useMemo(() => {
    if (!walletAddress) {
      return null;
    }

    const walletKey = normalizeAddress(walletAddress);

    return (
      users.find(
        (user) => normalizeAddress(user.walletAddress) === walletKey,
      ) ?? null
    );
  }, [users, walletAddress]);

  const currentUserRoles = currentUser?.roles ?? [];

  const openTasks = useMemo(
    () => tasks.filter((task) => task.status === "Open").length,
    [tasks],
  );

  const visibleMarketplaceTasks = useMemo(
    () => tasks.filter((task) => task.status === "Open"),
    [tasks],
  );

  const myJobs = useMemo(() => {
    if (!walletAddress) {
      return [];
    }

    const walletKey = normalizeAddress(walletAddress);

    return tasks.filter(
      (task) => normalizeAddress(task.clientAddress) === walletKey,
    );
  }, [tasks, walletAddress]);

  const myApplications = useMemo(() => {
    if (!walletAddress) {
      return [];
    }

    const walletKey = normalizeAddress(walletAddress);

    return applications.filter(
      (application) =>
        normalizeAddress(application.freelancerAddress) === walletKey,
    );
  }, [applications, walletAddress]);

  const myApplicants = useMemo(() => {
    if (!walletAddress) {
      return [];
    }

    const myTaskIds = new Set(myJobs.map((task) => task.id));

    return applications.filter((application) =>
      myTaskIds.has(application.taskId),
    );
  }, [applications, myJobs, walletAddress]);

  const myEscrows = useMemo(() => {
    if (!walletAddress) {
      return [];
    }

    const walletKey = normalizeAddress(walletAddress);

    return escrows.filter(
      (escrow) =>
        normalizeAddress(escrow.clientAddress) === walletKey ||
        normalizeAddress(escrow.freelancerAddress) === walletKey,
    );
  }, [escrows, walletAddress]);

  useEffect(() => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        users,
        tasks,
        applications,
        escrows,
      } satisfies MarketplaceStorage),
    );
  }, [users, tasks, applications, escrows]);

  useEffect(() => {
    if (!notice) {
      return;
    }

    const timer = window.setTimeout(() => {
      setNotice("");
    }, 5000);

    return () => window.clearTimeout(timer);
  }, [notice]);

  function closeProfileModal() {
    setIsProfileModalOpen(false);
    setProfileUsername("");
    setProfileRoles(["Freelancer"]);
    setProfileError("");
  }

  function chooseRole(role: UserRole) {
    setUserRole(role);
    setActivePage(role === "Client" ? "Dashboard" : "Marketplace");
  }

  async function connectWallet() {
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);

      await provider.send("eth_requestAccounts", []);

      const signer = await provider.getSigner();
      const address = await signer.getAddress();
      const network = await provider.getNetwork();
      const walletKey = normalizeAddress(address);

      setWalletAddress(address);

      const storedUser = users.find(
        (user) => normalizeAddress(user.walletAddress) === walletKey,
      );

      if (!storedUser) {
        setProfileUsername("");
        setProfileRoles(["Freelancer"]);
        setProfileError("");
        setIsProfileModalOpen(true);
      } else {
        const defaultRole = storedUser.roles.includes(userRole)
          ? userRole
          : storedUser.roles[0] ?? "Freelancer";

        setUserRole(defaultRole);
        setActivePage(defaultRole === "Client" ? "Dashboard" : "Marketplace");
      }

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice(
          "Wallet connected. Switch MetaMask to Ethereum Sepolia Testnet before contract actions.",
        );
        return;
      }

      setNotice(
        `Wallet ${shortenAddress(
          address,
        )} connected to Ethereum Sepolia Testnet.`,
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Wallet connection failed.";

      if (message.toLowerCase().includes("rejected")) {
        setNotice("MetaMask connection request was rejected.");
        return;
      }

      setNotice(`Unable to connect wallet: ${message}`);
    }
  }

  function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!walletAddress) {
      setProfileError("Connect a MetaMask wallet before saving your profile.");
      return;
    }

    const username = profileUsername.trim();

    if (username.length < 2) {
      setProfileError("Enter a display name with at least 2 characters.");
      return;
    }

    if (profileRoles.length === 0) {
      setProfileError("Select at least one workspace role.");
      return;
    }

    const uniqueRoles = Array.from(new Set(profileRoles));
    const walletKey = normalizeAddress(walletAddress);

    const newUser: UserProfile = {
      walletAddress,
      username,
      roles: uniqueRoles,
      createdAt: new Date().toISOString(),
    };

    setUsers((currentUsers) => [
      ...currentUsers.filter(
        (user) => normalizeAddress(user.walletAddress) !== walletKey,
      ),
      newUser,
    ]);

    const defaultRole = uniqueRoles[0];

    setUserRole(defaultRole);
    setActivePage(defaultRole === "Client" ? "Dashboard" : "Marketplace");
    closeProfileModal();

    setNotice(
      `Welcome, ${username}. Your local DFM profile is now saved for ${shortenAddress(
        walletAddress,
      )}.`,
    );
  }

  function toggleProfileRole(role: UserRole) {
    setProfileRoles((currentRoles) => {
      if (currentRoles.includes(role)) {
        return currentRoles.filter((currentRole) => currentRole !== role);
      }

      return [...currentRoles, role];
    });

    setProfileError("");
  }

  function resetDemoData() {
    const confirmed = window.confirm(
      "Reset all local DFM demo data? This removes profiles, tasks, applications and local escrow metadata from this browser. Sepolia blockchain transactions cannot be removed.",
    );

    if (!confirmed) {
      return;
    }

    window.localStorage.removeItem(STORAGE_KEY);

    setUsers([]);
    setTasks([]);
    setApplications([]);
    setEscrows([]);
    setWalletAddress(null);
    setUserRole("Freelancer");
    setActivePage("Marketplace");
    setIsModalOpen(false);
    setSelectedTask(null);
    closeProfileModal();

    setNotice(
      "Local demo data was reset. Reconnect a wallet to register a new profile.",
    );
  }

  function applyToTask(task: Task) {
    if (!walletAddress) {
      setNotice("Connect a freelancer MetaMask wallet before applying.");
      return;
    }

    if (!currentUser) {
      setNotice("Complete your profile before submitting a proposal.");
      setIsProfileModalOpen(true);
      return;
    }

    if (!currentUser.roles.includes("Freelancer")) {
      setNotice("This wallet is registered only as a client.");
      return;
    }

    if (
      normalizeAddress(task.clientAddress) === normalizeAddress(walletAddress)
    ) {
      setNotice("You cannot submit a proposal to your own task.");
      return;
    }

    const hasApplied = applications.some(
      (application) =>
        application.taskId === task.id &&
        normalizeAddress(application.freelancerAddress) ===
          normalizeAddress(walletAddress),
    );

    if (hasApplied) {
      setNotice("You have already submitted a proposal for this task.");
      return;
    }

    setSelectedTask(task);
    setNotice(`Application draft opened for “${task.title}”.`);
  }

  function createTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!walletAddress) {
      setNotice("Connect your client MetaMask wallet before posting a task.");
      return;
    }

    if (!currentUser?.roles.includes("Client")) {
      setNotice("This wallet is not registered as a client.");
      return;
    }

    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const category = String(formData.get("category") ?? "").trim();
    const budget = String(formData.get("budget") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();

    if (!title || !category || !budget || !description) {
      setNotice("Complete all task fields before publishing.");
      return;
    }

    if (!Number.isFinite(Number(budget)) || Number(budget) <= 0) {
      setNotice("Budget must be greater than 0 ETH.");
      return;
    }

    const newTask: Task = {
      id: createLocalId(),
      title,
      category,
      budget: `${budget} ETH`,
      description,
      client: currentUser.username,
      clientAddress: walletAddress,
      proposals: 0,
      status: "Open",
      createdAt: new Date().toISOString(),
    };

    setTasks((currentTasks) => [newTask, ...currentTasks]);

    event.currentTarget.reset();
    setIsModalOpen(false);

    setNotice(
      "Task posted successfully. A freelancer can now submit a proposal.",
    );
  }

  async function hireFreelancer(application: Application) {
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    if (!walletAddress) {
      setNotice("Connect a client MetaMask wallet before hiring a freelancer.");
      return;
    }

    if (!currentUser?.roles.includes("Client")) {
      setNotice("This wallet is not registered as a client.");
      return;
    }

    if (!application.freelancerAddress) {
      setNotice(
        "This proposal has no valid freelancer wallet address. Submit a new proposal after connecting MetaMask.",
      );
      return;
    }

    const task = tasks.find(
      (currentTask) => currentTask.id === application.taskId,
    );

    if (!task) {
      setNotice("Task was not found.");
      return;
    }

    if (
      normalizeAddress(task.clientAddress) !== normalizeAddress(walletAddress)
    ) {
      setNotice("Only the client who posted this task can hire a freelancer.");
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const network = await provider.getNetwork();

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice("Switch MetaMask to Ethereum Sepolia Testnet before hiring.");
        return;
      }

      if (normalizeAddress(signerAddress) !== normalizeAddress(walletAddress)) {
        setNotice(
          "MetaMask account changed. Reconnect the wallet before continuing.",
        );
        return;
      }

      if (
        normalizeAddress(signerAddress) ===
        normalizeAddress(application.freelancerAddress)
      ) {
        setNotice(
          "You cannot hire yourself. Switch MetaMask to a different client wallet.",
        );
        return;
      }

      const amountInEth = task.budget.replace(" ETH", "").trim();
      const amountInWei = parseEther(amountInEth);

      const escrowContract = new Contract(
        ESCROW_CONTRACT_ADDRESS,
        ESCROW_CONTRACT_ABI,
        signer,
      );

      setNotice("Confirm the Create Escrow transaction in MetaMask.");

      const transaction = await escrowContract.createJobEscrow(
        BigInt(task.id),
        application.freelancerAddress,
        amountInWei,
      );

      setNotice("Creating escrow on Sepolia. Waiting for confirmation...");

      const receipt = await transaction.wait();

      let contractEscrowId: number | undefined;

      for (const log of receipt.logs) {
        try {
          const parsedLog = escrowContract.interface.parseLog(log);

          if (parsedLog?.name === "EscrowCreated") {
            contractEscrowId = Number(parsedLog.args.escrowId);
            break;
          }
        } catch {
          // Ignore logs that do not belong to the DFM escrow contract.
        }
      }

      if (contractEscrowId === undefined) {
        setNotice(
          "Escrow was created, but its on-chain ID could not be read from the transaction event.",
        );
        return;
      }

      const newEscrow: Escrow = {
        id: createLocalId(),
        contractEscrowId,
        task: task.title,
        taskId: task.id,
        clientAddress: signerAddress,
        freelancer: application.freelancer,
        freelancerAddress: application.freelancerAddress,
        amount: task.budget,
        status: "Created",
        createdAt: new Date().toISOString(),
        createTransactionHash: receipt.hash,
      };

      setEscrows((currentEscrows) => [newEscrow, ...currentEscrows]);

      setApplications((currentApplications) =>
        currentApplications.filter(
          (currentApplication) =>
            currentApplication.taskId !== application.taskId,
        ),
      );

      setTasks((currentTasks) =>
        currentTasks.map((currentTask) =>
          currentTask.id === task.id
            ? { ...currentTask, status: "In progress" }
            : currentTask,
        ),
      );

      setNotice(
        `Escrow #${contractEscrowId} created on Sepolia. Transaction: ${receipt.hash.slice(
          0,
          10,
        )}...`,
      );
    } catch (error) {
      console.error("Create escrow error:", error);

      const message = errorMessage(error);

      if (message.includes("rejected")) {
        setNotice("Escrow creation was rejected in MetaMask.");
        return;
      }

      if (message.includes("client cannot be freelancer")) {
        setNotice(
          "You cannot hire yourself. Switch MetaMask to a different client wallet.",
        );
        return;
      }

      if (message.includes("insufficient funds")) {
        setNotice(
          "The client wallet needs enough SepoliaETH for the network fee.",
        );
        return;
      }

      setNotice(
        "Unable to create the escrow. Confirm the wallet, contract address, and Ethereum Sepolia network.",
      );
    }
  }

  async function fundEscrow(escrow: Escrow) {
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    if (!walletAddress) {
      setNotice("Connect the client wallet before funding an escrow.");
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const network = await provider.getNetwork();

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice(
          "Switch MetaMask to Ethereum Sepolia Testnet before funding.",
        );
        return;
      }

      if (
        normalizeAddress(signerAddress) !==
        normalizeAddress(escrow.clientAddress)
      ) {
        setNotice(
          "Only the client who created this escrow can fund it. Switch MetaMask to the client wallet.",
        );
        return;
      }

      const escrowContract = new Contract(
        ESCROW_CONTRACT_ADDRESS,
        ESCROW_CONTRACT_ABI,
        signer,
      );

      const onChainEscrow = await escrowContract.getEscrow(
        BigInt(escrow.contractEscrowId),
      );

      const amountInWei = onChainEscrow.amount;

      setNotice("Confirm the Fund Escrow transaction in MetaMask.");

      const transaction = await escrowContract.fundEscrow(
        BigInt(escrow.contractEscrowId),
        { value: amountInWei },
      );

      setNotice("Funding escrow on Sepolia. Waiting for confirmation...");

      const receipt = await transaction.wait();

      setEscrows((currentEscrows) =>
        currentEscrows.map((currentEscrow) =>
          currentEscrow.id === escrow.id
            ? {
                ...currentEscrow,
                status: "Funded",
                fundTransactionHash: receipt.hash,
              }
            : currentEscrow,
        ),
      );

      setNotice(
        `Escrow funded successfully. Transaction: ${receipt.hash.slice(
          0,
          10,
        )}...`,
      );
    } catch (error) {
      console.error("Fund escrow error:", error);

      const message = errorMessage(error);

      if (message.includes("rejected")) {
        setNotice("Escrow funding was rejected in MetaMask.");
        return;
      }

      if (message.includes("only the client")) {
        setNotice(
          "Only the client wallet that created this escrow can fund it.",
        );
        return;
      }

      if (message.includes("incorrect eth amount")) {
        setNotice(
          "The funding amount must exactly match the amount stored in the smart contract.",
        );
        return;
      }

      if (message.includes("created status")) {
        setNotice(
          "This escrow cannot be funded because it is no longer in Created status.",
        );
        return;
      }

      if (message.includes("insufficient funds")) {
        setNotice(
          "The client wallet needs enough SepoliaETH for the escrow amount and network fee.",
        );
        return;
      }

      setNotice(
        "Unable to fund the escrow. Confirm the client wallet and Ethereum Sepolia network.",
      );
    }
  }

  async function submitWork(escrow: Escrow) {
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    if (!walletAddress) {
      setNotice("Connect the freelancer wallet before submitting work.");
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const network = await provider.getNetwork();

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice(
          "Switch MetaMask to Ethereum Sepolia Testnet before submitting work.",
        );
        return;
      }

      if (
        normalizeAddress(signerAddress) !==
        normalizeAddress(escrow.freelancerAddress)
      ) {
        setNotice(
          "Only the selected freelancer can submit work. Switch MetaMask to the freelancer wallet.",
        );
        return;
      }

      const escrowContract = new Contract(
        ESCROW_CONTRACT_ADDRESS,
        ESCROW_CONTRACT_ABI,
        signer,
      );

      setNotice("Confirm the Submit Work transaction in MetaMask.");

      const transaction = await escrowContract.markWorkSubmitted(
        BigInt(escrow.contractEscrowId),
      );

      setNotice("Submitting work on Sepolia. Waiting for confirmation...");

      const receipt = await transaction.wait();

      setEscrows((currentEscrows) =>
        currentEscrows.map((currentEscrow) =>
          currentEscrow.id === escrow.id
            ? {
                ...currentEscrow,
                status: "Submitted",
                submitTransactionHash: receipt.hash,
              }
            : currentEscrow,
        ),
      );

      setNotice(
        `Work submitted successfully. Transaction: ${receipt.hash.slice(
          0,
          10,
        )}...`,
      );
    } catch (error) {
      console.error("Submit work error:", error);

      const message = errorMessage(error);

      if (message.includes("rejected")) {
        setNotice("Work submission was rejected in MetaMask.");
        return;
      }

      if (message.includes("only the freelancer")) {
        setNotice(
          "Only the freelancer assigned to this escrow can submit work.",
        );
        return;
      }

      if (message.includes("funded first")) {
        setNotice("Work can be submitted only after the escrow is funded.");
        return;
      }

      setNotice(
        "Unable to submit work. Confirm the freelancer wallet and try again.",
      );
    }
  }

  async function releasePayment(escrow: Escrow) {
    if (escrow.status !== "Submitted") {
      setNotice(
        "Payment can be released only after the freelancer submits work.",
      );
      return;
    }
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    if (!walletAddress) {
      setNotice("Connect the client wallet before releasing payment.");
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const network = await provider.getNetwork();

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice(
          "Switch MetaMask to Ethereum Sepolia Testnet before releasing payment.",
        );
        return;
      }

      if (
        normalizeAddress(signerAddress) !==
        normalizeAddress(escrow.clientAddress)
      ) {
        setNotice(
          "Only the client who created this escrow can release payment. Switch MetaMask to the client wallet.",
        );
        return;
      }

      const escrowContract = new Contract(
        ESCROW_CONTRACT_ADDRESS,
        ESCROW_CONTRACT_ABI,
        signer,
      );

      setNotice("Confirm the Release Payment transaction in MetaMask.");

      const transaction = await escrowContract.releasePayment(
        BigInt(escrow.contractEscrowId),
      );

      setNotice("Releasing payment on Sepolia. Waiting for confirmation...");

      const receipt = await transaction.wait();

      setEscrows((currentEscrows) =>
        currentEscrows.map((currentEscrow) =>
          currentEscrow.id === escrow.id
            ? {
                ...currentEscrow,
                status: "Released",
                releaseTransactionHash: receipt.hash,
              }
            : currentEscrow,
        ),
      );

      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === escrow.taskId ? { ...task, status: "Completed" } : task,
        ),
      );

      setNotice(
        `Payment released successfully. Transaction: ${receipt.hash.slice(
          0,
          10,
        )}...`,
      );
    } catch (error) {
      console.error("Release payment error:", error);

      const message = errorMessage(error);

      if (message.includes("rejected")) {
        setNotice("Payment release was rejected in MetaMask.");
        return;
      }

      if (message.includes("only the client")) {
        setNotice(
          "Only the client who created this escrow can release payment.",
        );
        return;
      }

      if (message.includes("submitted first")) {
        setNotice(
          "Payment can be released only after the freelancer submits work.",
        );
        return;
      }

      setNotice(
        "Unable to release payment. Confirm the client wallet and try again.",
      );
    }
  }

  async function refundClient(escrow: Escrow) {
    if (!window.ethereum) {
      setNotice(
        "MetaMask is not installed. Install MetaMask and refresh this page.",
      );
      return;
    }

    if (!walletAddress) {
      setNotice("Connect the client wallet before requesting a refund.");
      return;
    }

    try {
      const provider = new BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      const network = await provider.getNetwork();

      if (network.chainId !== SEPOLIA_CHAIN_ID) {
        setNotice(
          "Switch MetaMask to Ethereum Sepolia Testnet before requesting a refund.",
        );
        return;
      }

      if (
        normalizeAddress(signerAddress) !==
        normalizeAddress(escrow.clientAddress)
      ) {
        setNotice(
          "Only the client who created this escrow can request a refund. Switch MetaMask to the client wallet.",
        );
        return;
      }

      const escrowContract = new Contract(
        ESCROW_CONTRACT_ADDRESS,
        ESCROW_CONTRACT_ABI,
        signer,
      );

      setNotice("Confirm the Refund transaction in MetaMask.");

      const transaction = await escrowContract.refundClient(
        BigInt(escrow.contractEscrowId),
      );

      setNotice("Refunding the client on Sepolia. Waiting for confirmation...");

      const receipt = await transaction.wait();

      setEscrows((currentEscrows) =>
        currentEscrows.map((currentEscrow) =>
          currentEscrow.id === escrow.id
            ? {
                ...currentEscrow,
                status: "Refunded",
                refundTransactionHash: receipt.hash,
              }
            : currentEscrow,
        ),
      );

      setTasks((currentTasks) =>
        currentTasks.map((task) =>
          task.id === escrow.taskId ? { ...task, status: "Open" } : task,
        ),
      );

      setNotice(
        `Refund completed successfully. Transaction: ${receipt.hash.slice(
          0,
          10,
        )}...`,
      );
    } catch (error) {
      console.error("Refund error:", error);

      const message = errorMessage(error);

      if (message.includes("rejected")) {
        setNotice("Refund transaction was rejected in MetaMask.");
        return;
      }

      if (message.includes("only the client")) {
        setNotice(
          "Only the client who created this escrow can request a refund.",
        );
        return;
      }

      if (message.includes("only funded escrow")) {
        setNotice(
          "A refund is allowed only while escrow is Funded and before work submission.",
        );
        return;
      }

      setNotice(
        "Unable to refund this escrow. Confirm the client wallet and try again.",
      );
    }
  }

  function pageContent() {
    if (activePage === "Escrows") {
      return (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">On-chain payment protection</p>
              <h1>My Escrows</h1>
              <p>
                Only escrows connected to your current wallet are shown here.
                Contract actions are executed through MetaMask on Ethereum
                Sepolia.
              </p>
            </div>
          </div>

          {!walletAddress ? (
            <div className="empty-state">
              <div className="empty-mark">00</div>
              <h2>Connect your wallet</h2>
              <p>Connect MetaMask to see escrows assigned to your wallet.</p>
            </div>
          ) : myEscrows.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">00</div>
              <h2>No escrows yet</h2>
              <p>
                A new on-chain escrow appears here after a client hires a
                freelancer.
              </p>
            </div>
          ) : (
            <div className="escrow-list">
              {myEscrows.map((escrow) => {
                const isClient =
                  normalizeAddress(escrow.clientAddress) ===
                  normalizeAddress(walletAddress);

                const isFreelancer =
                  normalizeAddress(escrow.freelancerAddress) ===
                  normalizeAddress(walletAddress);

                return (
                  <article className="escrow-card" key={escrow.id}>
                    <div>
                      <p className="eyebrow">
                        On-chain escrow #{escrow.contractEscrowId}
                      </p>
                      <h2>{escrow.task}</h2>
                      <p>Client: {shortenAddress(escrow.clientAddress)}</p>
                      <p>Freelancer: {escrow.freelancer}</p>
                    </div>

                    <div className="escrow-side">
                      <span
                        className={`status status-${escrow.status.toLowerCase()}`}
                      >
                        {escrow.status}
                      </span>

                      <strong>{escrow.amount}</strong>

                      {isClient && escrow.status === "Created" && (
                        <button
                          className="button primary"
                          type="button"
                          onClick={() => fundEscrow(escrow)}
                        >
                          Fund escrow
                        </button>
                      )}

                      {isClient && escrow.status === "Funded" && (
                        <>
                          <p className="escrow-action-note">
                            Waiting for the freelancer to submit completed work.
                          </p>

                          <button
                            className="button secondary"
                            type="button"
                            onClick={() => refundClient(escrow)}
                          >
                            Refund client
                          </button>
                        </>
                      )}

                      {isFreelancer && escrow.status === "Funded" && (
                        <button
                          className="button primary"
                          type="button"
                          onClick={() => submitWork(escrow)}
                        >
                          Submit work
                        </button>
                      )}

                      {isFreelancer && escrow.status === "Submitted" && (
                        <p className="escrow-action-note">
                          Work submitted. Waiting for client approval.
                        </p>
                      )}

                      {isClient && escrow.status === "Submitted" && (
                        <>
                          <p className="escrow-action-note">
                            Work was submitted. You can now release the escrow
                            payment.
                          </p>

                          <button
                            className="button primary"
                            type="button"
                            onClick={() => releasePayment(escrow)}
                          >
                            Release payment
                          </button>
                        </>
                      )}

                      {isFreelancer && escrow.status === "Released" && (
                        <p className="escrow-action-note">
                          Payment released to your freelancer wallet.
                        </p>
                      )}

                      {isClient && escrow.status === "Refunded" && (
                        <p className="escrow-action-note">
                          Escrow funds were returned to your client wallet.
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      );
    }

    if (activePage === "My Work") {
      const freelancerEscrows = walletAddress
        ? escrows.filter(
            (escrow) =>
              normalizeAddress(escrow.freelancerAddress) ===
              normalizeAddress(walletAddress),
          )
        : [];

      return (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Freelancer workspace</p>
              <h1>My Work</h1>
              <p>Submit completed work for funded on-chain escrows.</p>
            </div>
          </div>

          {!walletAddress ? (
            <div className="empty-state">
              <div className="empty-mark">01</div>
              <h2>Connect your wallet</h2>
              <p>Connect the freelancer wallet to see assigned escrow work.</p>
            </div>
          ) : freelancerEscrows.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">02</div>
              <h2>No assigned work</h2>
              <p>
                Escrows assigned to this freelancer wallet will appear here.
              </p>
            </div>
          ) : (
            <div className="escrow-list">
              {freelancerEscrows.map((escrow) => (
                <article className="escrow-card" key={escrow.id}>
                  <div>
                    <p className="eyebrow">
                      On-chain escrow #{escrow.contractEscrowId}
                    </p>
                    <h2>{escrow.task}</h2>
                    <p>Client: {shortenAddress(escrow.clientAddress)}</p>
                  </div>

                  <div className="escrow-side">
                    <span
                      className={`status status-${escrow.status.toLowerCase()}`}
                    >
                      {escrow.status}
                    </span>

                    <strong>{escrow.amount}</strong>

                    {escrow.status === "Funded" && (
                      <button
                        className="button primary"
                        type="button"
                        onClick={() => submitWork(escrow)}
                      >
                        Submit work
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (activePage === "My Applications") {
      return (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Freelancer workspace</p>
              <h1>My Applications</h1>
              <p>
                Only proposals submitted by your current wallet appear here.
              </p>
            </div>
          </div>

          {!walletAddress ? (
            <div className="empty-state">
              <div className="empty-mark">01</div>
              <h2>Connect your wallet</h2>
              <p>Connect MetaMask to see your submitted proposals.</p>
            </div>
          ) : myApplications.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">01</div>
              <h2>No submitted applications yet</h2>
              <p>
                Browse open tasks in the marketplace and submit your first
                proposal.
              </p>
              <button
                className="button primary"
                type="button"
                onClick={() => setActivePage("Marketplace")}
              >
                Browse tasks
              </button>
            </div>
          ) : (
            <div className="escrow-list">
              {myApplications.map((application) => (
                <article className="escrow-card" key={application.id}>
                  <div>
                    <p className="eyebrow">Proposal status</p>
                    <h2>{application.taskTitle}</h2>
                    <p>Freelancer: {application.freelancer}</p>
                    <p>Message: {application.message}</p>
                  </div>

                  <div className="escrow-side">
                    <span className="status status-created">
                      {application.status}
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (activePage === "Applicants") {
      return (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Client workspace</p>
              <h1>Applicants</h1>
              <p>
                Only proposals for tasks posted by your current wallet appear
                here.
              </p>
            </div>
          </div>

          {!walletAddress ? (
            <div className="empty-state">
              <div className="empty-mark">02</div>
              <h2>Connect your wallet</h2>
              <p>Connect the client wallet to review applicants.</p>
            </div>
          ) : myApplicants.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">02</div>
              <h2>No applicants yet</h2>
              <p>
                Freelancer proposals for your posted tasks will appear here.
              </p>
            </div>
          ) : (
            <div className="escrow-list">
              {myApplicants.map((application) => (
                <article className="escrow-card" key={application.id}>
                  <div>
                    <p className="eyebrow">New proposal</p>
                    <h2>{application.taskTitle}</h2>
                    <p>Freelancer: {application.freelancer}</p>
                    <p>
                      Wallet: {shortenAddress(application.freelancerAddress)}
                    </p>
                    <p>Message: {application.message}</p>
                  </div>

                  <div className="escrow-side">
                    <span className="status status-created">
                      {application.status}
                    </span>

                    <button
                      className="button primary"
                      type="button"
                      onClick={() => hireFreelancer(application)}
                    >
                      Hire freelancer
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    if (activePage === "My Jobs") {
      return (
        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Client workspace</p>
              <h1>My Jobs</h1>
              <p>Only tasks posted by your current wallet are shown here.</p>
            </div>

            <button
              className="button primary"
              type="button"
              onClick={() => {
                if (!walletAddress) {
                  setNotice("Connect a client wallet before posting a task.");
                  return;
                }

                setIsModalOpen(true);
              }}
            >
              Post a task
            </button>
          </div>

          {!walletAddress ? (
            <div className="empty-state">
              <div className="empty-mark">03</div>
              <h2>Connect your wallet</h2>
              <p>Connect the client wallet to post and manage your tasks.</p>
            </div>
          ) : myJobs.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">03</div>
              <h2>No tasks posted yet</h2>
              <p>Create a task to begin your decentralized hiring flow.</p>
              <button
                className="button primary"
                type="button"
                onClick={() => setIsModalOpen(true)}
              >
                Post a task
              </button>
            </div>
          ) : (
            <div className="task-grid">
              {myJobs.map((task) => (
                <article className="task-card" key={task.id}>
                  <div className="task-card-top">
                    <span className="tag">{task.category}</span>
                    <span className="task-status">{task.status}</span>
                  </div>

                  <h3>{task.title}</h3>
                  <p>{task.description}</p>

                  <div className="task-meta">
                    <div>
                      <span>Budget</span>
                      <strong>{task.budget}</strong>
                    </div>
                    <div>
                      <span>Proposals</span>
                      <strong>{task.proposals}</strong>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      );
    }

    return (
      <>
        <div className="trust-ticker" aria-label="DFM platform highlights">
          <div className="trust-ticker-track">
            <span>ON-CHAIN ESCROW</span>
            <span>◆</span>
            <span>PAYMENTS HELD IN SMART CONTRACTS</span>
            <span>◆</span>
            <span>ETHEREUM SEPOLIA TESTNET</span>
            <span>◆</span>
            <span>NO PLATFORM PAYMENT CUSTODY</span>
            <span>◆</span>
            <span>CLIENT AND FREELANCER PROTECTION</span>
            <span>◆</span>

            <span aria-hidden="true">ON-CHAIN ESCROW</span>
            <span aria-hidden="true">◆</span>
            <span aria-hidden="true">PAYMENTS HELD IN SMART CONTRACTS</span>
            <span aria-hidden="true">◆</span>
            <span aria-hidden="true">ETHEREUM SEPOLIA TESTNET</span>
            <span aria-hidden="true">◆</span>
            <span aria-hidden="true">NO PLATFORM PAYMENT CUSTODY</span>
            <span aria-hidden="true">◆</span>
            <span aria-hidden="true">CLIENT AND FREELANCER PROTECTION</span>
            <span aria-hidden="true">◆</span>
          </div>
        </div>

        <section className="dashboard-intro">
          <div className="hero-copy">
            <p className="eyebrow">Decentralized freelance marketplace</p>

            <h1>
              Work securely.
              <span>Pay with confidence.</span>
            </h1>

            <p className="intro-copy">
              DFM uses Ethereum smart-contract escrow to hold the agreed payment
              until the freelancer submits work and the client releases it.
            </p>

            <div className="hero-actions">
              <button
                className="button primary"
                type="button"
                onClick={() => setActivePage("Marketplace")}
              >
                Explore tasks
              </button>

              <button
                className="button hero-secondary"
                type="button"
                onClick={() => setActivePage("Escrows")}
              >
                View escrow flow
              </button>
            </div>

            <div className="hero-proof">
              <span>Ethereum Sepolia</span>
              <span>Smart contract escrow</span>
              <span>No payment custody</span>
            </div>
          </div>

          <div className="hero-background-visual" aria-hidden="true">
            <img src="/images/escrow-flow.png" alt="" />
          </div>

          <div className="contract-card">
            <p className="eyebrow">Network</p>
            <h2>Ethereum Sepolia</h2>
            <p>
              Escrow lifecycle actions are executed through MetaMask
              transactions.
            </p>
            <span className="network-pill">
              <span className="network-dot" />
              Testnet deployment
            </span>
          </div>
        </section>

        <section className="metric-grid" aria-label="Marketplace metrics">
          <article className="metric-card">
            <p>Open tasks</p>
            <strong>{openTasks}</strong>
            <span>Available in this browser’s local demo data</span>
          </article>

          <article className="metric-card">
            <p>My escrows</p>
            <strong>{myEscrows.length}</strong>
            <span>Connected to the current wallet</span>
          </article>

          <article className="metric-card">
            <p>Platform fee</p>
            <strong>0%</strong>
            <span>Prototype business rule</span>
          </article>
        </section>

        <section className="content-section">
          <div className="section-heading">
            <div>
              <p className="eyebrow">Marketplace</p>
              <h2>Open tasks</h2>
              <p>Choose a task and send a proposal to its client.</p>
            </div>

            {currentUserRoles.includes("Client") && (
              <button
                className="button primary"
                type="button"
                onClick={() => setIsModalOpen(true)}
              >
                Post a task
              </button>
            )}
          </div>

          {visibleMarketplaceTasks.length === 0 ? (
            <div className="empty-state">
              <div className="empty-mark">00</div>
              <h2>No open tasks yet</h2>
              <p>
                Register as a client and publish a task to start the marketplace
                demo.
              </p>
            </div>
          ) : (
            <div className="task-grid">
              {visibleMarketplaceTasks.map((task) => (
                <article className="task-card" key={task.id}>
                  <div className="task-card-top">
                    <span className="tag">{task.category}</span>
                    <span className="task-status">{task.status}</span>
                  </div>

                  <h3>{task.title}</h3>
                  <p>{task.description}</p>

                  <div className="task-meta">
                    <div>
                      <span>Budget</span>
                      <strong>{task.budget}</strong>
                    </div>

                    <div>
                      <span>Client</span>
                      <strong>{task.client}</strong>
                    </div>

                    <div>
                      <span>Proposals</span>
                      <strong>{task.proposals}</strong>
                    </div>
                  </div>

                  {currentUserRoles.includes("Freelancer") && (
                    <button
                      className="button secondary full-width"
                      type="button"
                      onClick={() => applyToTask(task)}
                    >
                      Send proposal
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </>
    );
  }

  const navigationPages = currentUserRoles.includes("Client")
    ? ["Dashboard", "My Jobs", "Applicants", "Escrows"]
    : ["Marketplace", "My Applications", "My Work", "Escrows"];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <nav className="navigation" aria-label="Primary navigation">
          {navigationPages.map((page) => (
            <button
              className={activePage === page ? "nav-item active" : "nav-item"}
              key={page}
              type="button"
              onClick={() => setActivePage(page)}
            >
              {page}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <p>Ethereum Sepolia</p>
          <span>Testnet deployment</span>

          <button
            className="button secondary full-width"
            type="button"
            onClick={resetDemoData}
          >
            Reset demo data
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <p className="topbar-label">DFM Prototype</p>
            <p className="topbar-subtitle">
              {currentUser
                ? `${currentUser.username} · ${currentUser.roles.join(" & ")}`
                : "Connect a wallet to create your local profile"}
            </p>
          </div>

          {currentUserRoles.length > 1 && (
            <div className="role-switcher" aria-label="Choose workspace role">
              <button
                className={
                  userRole === "Client" ? "role-button active" : "role-button"
                }
                type="button"
                onClick={() => chooseRole("Client")}
              >
                Client
              </button>

              <button
                className={
                  userRole === "Freelancer"
                    ? "role-button active"
                    : "role-button"
                }
                type="button"
                onClick={() => chooseRole("Freelancer")}
              >
                Freelancer
              </button>
            </div>
          )}

          {currentUserRoles.length === 1 && (
            <div className="role-switcher" aria-label="Current workspace role">
              <button className="role-button active" type="button">
                {currentUserRoles[0]}
              </button>
            </div>
          )}

          <button
            className="wallet-button"
            type="button"
            onClick={connectWallet}
          >
            <span className="wallet-indicator" />
            {walletAddress ? shortenAddress(walletAddress) : "Connect wallet"}
          </button>
        </header>

        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Close notification"
            >
              ×
            </button>
          </div>
        )}

        <div className="page-content">{pageContent()}</div>
      </main>

      {isProfileModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal compact"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-title"
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">DFM local profile</p>
                <h2 id="profile-title">Set up your workspace</h2>
              </div>
            </div>

            <p className="proposal-title">
              Wallet:{" "}
              {walletAddress ? shortenAddress(walletAddress) : "Not connected"}
            </p>

            <form onSubmit={saveProfile}>
              <label>
                Display name
                <input
                  value={profileUsername}
                  onChange={(event) => {
                    setProfileUsername(event.target.value);
                    setProfileError("");
                  }}
                  required
                  minLength={2}
                  placeholder="Example: Alex Chen"
                />
              </label>

              <div className="profile-role-options">
                <p className="eyebrow">Choose your role or roles</p>

                <label>
                  <input
                    type="checkbox"
                    checked={profileRoles.includes("Client")}
                    onChange={() => toggleProfileRole("Client")}
                  />
                  Client — post tasks, review applicants and fund escrows
                </label>

                <label>
                  <input
                    type="checkbox"
                    checked={profileRoles.includes("Freelancer")}
                    onChange={() => toggleProfileRole("Freelancer")}
                  />
                  Freelancer — browse tasks, submit proposals and deliver work
                </label>
              </div>

              {profileError && (
                <p className="form-error" role="alert">
                  {profileError}
                </p>
              )}

              <div className="modal-actions">
                <button className="button primary" type="submit">
                  Save profile
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {isModalOpen && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="post-task-title"
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">Client action</p>
                <h2 id="post-task-title">Post a new task</h2>
              </div>

              <button
                className="icon-button"
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={createTask}>
              <label>
                Task title
                <input
                  name="title"
                  required
                  placeholder="Example: Build a React landing page"
                />
              </label>

              <div className="form-grid">
                <label>
                  Category
                  <select name="category" defaultValue="Frontend">
                    <option>Frontend</option>
                    <option>Web Design</option>
                    <option>Blockchain</option>
                    <option>Content</option>
                  </select>
                </label>

                <label>
                  Budget in ETH
                  <input
                    name="budget"
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    placeholder="0.05"
                  />
                </label>
              </div>

              <label>
                Description
                <textarea
                  name="description"
                  required
                  placeholder="Describe the expected deliverables, technology, and deadline."
                />
              </label>

              <div className="modal-actions">
                <button
                  className="button secondary"
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancel
                </button>

                <button className="button primary" type="submit">
                  Publish task
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedTask && (
        <div className="modal-backdrop" role="presentation">
          <section
            className="modal compact"
            role="dialog"
            aria-modal="true"
            aria-labelledby="apply-title"
          >
            <div className="modal-header">
              <div>
                <p className="eyebrow">Freelancer action</p>
                <h2 id="apply-title">Send proposal</h2>
              </div>

              <button
                className="icon-button"
                type="button"
                onClick={() => {
                  setSelectedTask(null);
                  setProposalMessage("");
                  setProposalError("");
                }}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <p className="proposal-title">{selectedTask.title}</p>

            <label>
              Proposal message
              <textarea
                value={proposalMessage}
                onChange={(event) => {
                  setProposalMessage(event.target.value);

                  if (proposalError) {
                    setProposalError("");
                  }
                }}
                placeholder="Explain why you are a good fit for this task."
                aria-invalid={Boolean(proposalError)}
                aria-describedby={proposalError ? "proposal-error" : undefined}
              />
              {proposalError && (
                <p id="proposal-error" className="form-error" role="alert">
                  {proposalError}
                </p>
              )}
            </label>

            <div className="modal-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => {
                  setSelectedTask(null);
                  setProposalMessage("");
                  setProposalError("");
                }}
              >
                Cancel
              </button>

              <button
                className="button primary"
                type="button"
                onClick={() => {
                  if (!proposalMessage.trim()) {
                    setProposalError(
                      "Please write a proposal message before submitting.",
                    );
                    return;
                  }

                  if (!walletAddress || !currentUser) {
                    setProposalError(
                      "Connect and register your freelancer MetaMask wallet before submitting a proposal.",
                    );
                    return;
                  }

                  const newApplication: Application = {
                    id: createLocalId(),
                    taskId: selectedTask.id,
                    taskTitle: selectedTask.title,
                    freelancer: currentUser.username,
                    freelancerAddress: walletAddress,
                    message: proposalMessage.trim(),
                    status: "Pending",
                    createdAt: new Date().toISOString(),
                  };

                  setApplications((currentApplications) => [
                    newApplication,
                    ...currentApplications,
                  ]);

                  setTasks((currentTasks) =>
                    currentTasks.map((task) =>
                      task.id === selectedTask.id
                        ? { ...task, proposals: task.proposals + 1 }
                        : task,
                    ),
                  );

                  setNotice(
                    "Proposal saved locally. The client will see it only in Applicants for their wallet-owned task.",
                  );
                  setProposalError("");
                  setProposalMessage("");
                  setSelectedTask(null);
                }}
              >
                Submit proposal
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
