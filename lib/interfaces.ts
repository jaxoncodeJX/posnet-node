import { PaymentTypes } from './utils';

/**
 * name: Name of goods - Up to 40 characters
 * vat: VAT rate - Rate number provided (0 - 6)
 * price: Price of goods - Up to 9999999999
 * cancellationFlag: Item cancellation flag false-no cancellation, true – item cancellation - Default false
 * totalAmount: Total amount - Up to 9999999999
 * qty: Number of goods - Default 1,000
 * description: Goods description - Default empty. Up to 35 characters
 * unit: Measure unit - Up to 4 characters
 * discountType: Discount(true)/narzut(false) - Default discount
 * discountName: Discount/surcharge name - Default empty. Up to 25 characters
 * percentDiscount: Per cent discount/surcharge value - Up to 99.99%
 * amountDiscount: Amount discount/surcharge value - Discount can nt exceed the value of goods. The total of surcharge and price of goods can not exceed the scope of wa parameter
 */
export class PosnetItem {
    name: string;
    vat: number;
    price: number;
    cancellationFlag?: boolean;
    totalAmount?: number;
    qty?: number;
    description?: string;
    unit?: string;
    discountType?: boolean;
    discountName?: string;
    percentDiscount?: number;
    amountDiscount?: number;
    
    constructor(args: PosnetItemArgs) {
        this.name = args.name;
        this.vat = args.vat;
        this.price = args.price;
        this.cancellationFlag = args.cancellationFlag ?? false;
        this.totalAmount = args.totalAmount;
        this.qty = args.qty;
        this.description = args.description;
        this.unit = args.unit;
        this.discountType = args.discountType;
        this.discountName = args.discountName;
        this.percentDiscount = args.percentDiscount;
        this.amountDiscount = args.amountDiscount;
    }
}

export interface PosnetItemArgs {
    name: string;
    vat: number;
    price: number;
    cancellationFlag?: boolean;
    totalAmount?: number;
    qty?: number;
    description?: string;
    unit?: string;
    discountType?: boolean;
    discountName?: string;
    percentDiscount?: number;
    amountDiscount?: number;
}

export interface PosnetPaymentArgs {
    type: number;
    amount: number;
    change: number;
    form?: string;
    flag?: boolean;
}

export class PosnetPayment {
    type: number;
    amount: number;
    change: number;
    form?: string;
    flag?: boolean;

    constructor(args: PosnetPaymentArgs) {
        if (PaymentTypes[args.type] === undefined) throw Error('Posnet: Payment type is not valid');
        this.type = PaymentTypes[args.type];
        this.amount = args.amount;
        this.change = args.change;
        this.form = args.form;
        this.flag = args.flag;
    }
}

export class PosnetChange {
    amount: number;
    type: number;
    constructor(type: string, amount: number) {
        if (PaymentTypes[type] === undefined) throw Error('Posnet: Payment type is not valid');
        this.amount = amount;
        this.type = PaymentTypes[type];
    }
}

/**
 * @param {number} subtotal: fiscal sum of all goods
 * @param {number} paid: amount paid
 * @param {number} change: amount of change
 */
export class PosnetEndTransaction {
    subtotal: number;
    paid: number;
    change: number;
    
    constructor(subtotal: number, paid: number, change: number) {
        this.subtotal = subtotal;
        this.paid = paid;
        this.change = change;
    }
}

export class PosnetPromoDiscount {
    vat: number;
    value: number;
    name: string;

    constructor(vat: number, value: number, name: string) {
        this.vat = vat;
        this.value = value;
        this.name = name;
    }
}

export class PosnetDiscountVat {
    vat: number;
    value: number;
    valueInPercent: boolean;
    name: string;

    constructor(vat: number, name:string, value: number, valueInPercent: boolean = false) {
        this.vat = vat;
        this.value = value;
        this.valueInPercent = valueInPercent;
        this.name = name;
    }
}


/**
* companyName: must be max 256 characters
 * postalCode: must be in format NN-NNN
 * city:must be max 70 characters
 * post: must be max 70 characters
 * street: must be max 70 characters
 * houseNumber: must be max 15 characters
 * apartmentNumber: must be max 15 characters
 * testPrint: true - test print only, false - save
 */

export interface PosnetHeaderArgs {
    companyName: string;        
    postalCode: string;         
    city: string;               
    post?: string;              
    street?: string;            
    houseNumber?: string;       
    apartmentNumber?: string;   
    additionalData?: string;    
    testPrint?: boolean;        
}

export class PosnetHeader {
    companyName: string;
    postalCode: string;
    city: string;
    post?: string;
    street?: string;
    houseNumber?: string;
    apartmentNumber?: string;
    additionalData?: string;
    testPrint: boolean;

    constructor(args: PosnetHeaderArgs) {
        
        if (!args.companyName || args.companyName.length > 256) {
            throw new Error('Posnet: Company name is required and must be max 256 characters');
        }
        if (!args.postalCode || !/^\d{2}-\d{3}$/.test(args.postalCode)) {
            throw new Error('Posnet: Postal code is required and must be in format NN-NNN');
        }
        if (!args.city || args.city.length > 70) {
            throw new Error('Posnet: City is required and must be max 70 characters');
        }

        
        if (args.post && args.post.length > 70) {
            throw new Error('Posnet: Post field must be max 70 characters');
        }
        if (args.street && args.street.length > 70) {
            throw new Error('Posnet: Street field must be max 70 characters');
        }
        if (args.houseNumber && args.houseNumber.length > 15) {
            throw new Error('Posnet: House number must be max 15 characters');
        }
        if (args.apartmentNumber && args.apartmentNumber.length > 15) {
            throw new Error('Posnet: Apartment number must be max 15 characters');
        }

        this.companyName = args.companyName;
        this.postalCode = args.postalCode;
        this.city = args.city;
        this.post = args.post;
        this.street = args.street;
        this.houseNumber = args.houseNumber;
        this.apartmentNumber = args.apartmentNumber;
        this.additionalData = args.additionalData;
        this.testPrint = args.testPrint ?? false;
    }

    /**
     * Builds the header string with proper formatting tags
     * @returns Formatted header string for Posnet protocol
     */
    buildHeaderString(): string {
        let headerParts: string[] = [];

        
        headerParts.push('&c');
        headerParts.push(`&1${this.companyName}&1`);
        headerParts.push('&c');
        
        
        if (this.street || this.houseNumber) {
            headerParts.push('\n&c');
            if (this.street) {
                headerParts.push(`&5${this.street}&5`);
            }
            if (this.houseNumber) {
                headerParts.push(` &6${this.houseNumber}&6`);
            }
        }

        
        headerParts.push('\n&c');
        headerParts.push(`&2${this.postalCode}&2 &3${this.city}&3`);
        headerParts.push('&c');

        
        if (this.additionalData) {
            headerParts.push('\n&c');
            headerParts.push(`&8${this.additionalData}&8`);
            headerParts.push('&c');
        }

        return headerParts.join('');
    }
}

/**
 * Interface for service data configuration
 * Represents service company information for fiscalization
 */
export interface PosnetServiceDataArgs {
    serviceNip: string;     // Service company NIP (required, exactly 10 digits)
}

export class PosnetServiceData {
    serviceNip: string;

    constructor(args: PosnetServiceDataArgs) {
        // Validate service NIP format (must be exactly 10 digits)
        if (!args.serviceNip) {
            throw new Error('Posnet: Service NIP is required');
        }
        if (!/^\d{10}$/.test(args.serviceNip)) {
            throw new Error('Posnet: Service NIP must be exactly 10 digits');
        }

        this.serviceNip = args.serviceNip;
    }
}

/**
 * Interface for fiscalization configuration
 * This interface represents all parameters for the fiscalize command
 */
export interface PosnetFiscalizationArgs {
    nip: string;                    // NIP number (required) - exactly 10 digits
    dailyCounter?: boolean;         // Receipt counter type (optional) - true: daily, false: continuous
    registrationNumber?: string;   // Registration number (optional) - up to 14 characters
    currentDateTime?: Date;         // Current date and time (optional)
    printReport?: boolean;          // Print fiscalization report (optional) - default true
    usageType?: number;             // Usage type (optional) - 1: permanent, 2: reserve, 3: mobile, 5: other
    ownershipType?: number;         // Ownership type (optional) - 1: own, 2: lease, 3: leasing, 4: rent, 5: other
}

export class PosnetFiscalization {
    nip: string;
    dailyCounter?: boolean;
    registrationNumber?: string;
    currentDateTime?: Date;
    printReport?: boolean;
    usageType?: number;
    ownershipType?: number;

    constructor(args: PosnetFiscalizationArgs) {
        
        if (!args.nip) {
            throw new Error('Posnet: NIP is required for fiscalization');
        }
        
        
        if (!/^\d{10}$/.test(args.nip)) {
            throw new Error('Posnet: NIP must be exactly 10 digits');
        }

        
        if (args.registrationNumber && args.registrationNumber.length > 14) {
            throw new Error('Posnet: Registration number must be max 14 characters');
        }

        
        if (args.usageType && ![1, 2, 3, 5].includes(args.usageType)) {
            throw new Error('Posnet: Usage type must be 1 (permanent), 2 (reserve), 3 (mobile) or 5 (other)');
        }

        
        if (args.ownershipType && ![1, 2, 3, 4, 5].includes(args.ownershipType)) {
            throw new Error('Posnet: Ownership type must be 1 (own), 2 (lease), 3 (leasing), 4 (rent) or 5 (other)');
        }

        this.nip = args.nip;
        this.dailyCounter = args.dailyCounter;
        this.registrationNumber = args.registrationNumber;
        this.currentDateTime = args.currentDateTime;
        this.printReport = args.printReport ?? true;
        this.usageType = args.usageType;
        this.ownershipType = args.ownershipType;
    }

    /**
     * Format date for Posnet protocol
     * @returns Formatted date string in YYYY-MM-DD;HH:mm format
     */
    private formatDateTime(): string {
        if (!this.currentDateTime) {
            return '';
        }

        const year = this.currentDateTime.getFullYear();
        const month = String(this.currentDateTime.getMonth() + 1).padStart(2, '0');
        const day = String(this.currentDateTime.getDate()).padStart(2, '0');
        const hours = String(this.currentDateTime.getHours()).padStart(2, '0');
        const minutes = String(this.currentDateTime.getMinutes()).padStart(2, '0');

        return `${year}-${month}-${day};${hours}:${minutes}`;
    }

    /**
     * Build fiscalization command parameters
     * @returns Object with command parameters
     */
    buildCommandParams(): { [key: string]: string } {
        const params: { [key: string]: string } = {
            ni: this.nip
        };

        if (this.dailyCounter !== undefined) {
            params.dl = this.dailyCounter ? '1' : '0';
        }

        if (this.registrationNumber) {
            params.rn = this.registrationNumber;
        }

        if (this.currentDateTime) {
            params.da = this.formatDateTime();
        }

        if (this.printReport !== undefined) {
            params.pr = this.printReport ? '1' : '0';
        }

        if (this.usageType !== undefined) {
            params.ut = this.usageType.toString();
        }

        if (this.ownershipType !== undefined) {
            params.ot = this.ownershipType.toString();
        }

        return params;
    }
}

/**
 * Enum for Usage Types
 */
export enum PosnetUsageType {
    PERMANENT = 1,
    RESERVE = 2,
    MOBILE = 3,
    OTHER = 5
}

/**
 * Enum for Ownership Types
 */
export enum PosnetOwnershipType {
    OWN = 1,
    LEASE = 2,
    LEASING = 3,
    RENT = 4,
    OTHER = 5
}

/**
 * ni: Customer NIP (mandatory, up to 30 characters, cannot be blank)
 * dw: Print as highlighted? (default: true)
 * ds: Description before NIP number (up to 56 characters, default: "NIP NABYWCY:")
 */
export interface PosnetTrnipsetArgs {
  ni: string;
  dw?: boolean;
  ds?: string;
}


export class PosnetTrnipset {
  ni: string;
  dw?: boolean;
  ds?: string;

  constructor(args: PosnetTrnipsetArgs) {
    
    if (!args.ni) {
      throw new Error('Posnet: Buyers NIP is a mandatory parameter');
    }
    if (args.ni.length > 30) {
      throw new Error('Posnet: Buyers NIP cannot be longer than 30 characters');
    }

    if (args.ds && args.ds.length > 56) {
      throw new Error('Posnet: Description cannot be longer than 56 characters');
    }

    this.ni = args.ni;
    this.dw = args.dw;
    this.ds = args.ds;
  }

  /**
   * Forms command parameters to be sent
   * @returns Array of strings with command parameters
   */
  buildCommandParams(): string[] {
    const params: string[] = [];
    
    params.push(`ni${this.ni}`);

    if (this.dw !== undefined) {
      params.push(`dw${this.dw ? '1' : '0'}`);
    }

    if (this.ds !== undefined) {
      params.push(`ds${this.ds}`);
    }

    return params;
  }
}

