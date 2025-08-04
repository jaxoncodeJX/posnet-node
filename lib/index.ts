import { EventEmitter } from 'events';
import { SerialPort } from "serialport";
const { encode } = require('single-byte');
import * as dayjs from 'dayjs'
import { errors } from "./errors"
import { crc16_ccitt } from "./utils"
import { PosnetChange, PosnetEndTransaction, PosnetItem, PosnetPayment, PosnetPromoDiscount, PosnetDiscountVat, PosnetHeader, PosnetServiceData, PosnetFiscalization,  PosnetTrnipset, PosnetTrnipsetArgs } from './interfaces';

const STX = 0x02
const ETX = 0x03
const TAB = 0x09
const FMT = 'fn200'
const LF = 0xA

export class Posnet extends EventEmitter {
    debug = false;
    eventEmitter = new EventEmitter();
    port?: SerialPort;
    transactionInited: boolean = false;
    formStarted: boolean =  false;

    constructor(debug: boolean = false) {
        super();

        this.debug = debug
    }

    /**
     * @description Open serial port, and start listening for data
     * @param { string } port
     * @returns { Posnet }
     */
    open(port: string): Promise<boolean> {
        return new Promise((resolve, reject) => {
            this.port = new SerialPort({
                path: port,
                baudRate: 9600,
                autoOpen: true
            })

            this.port.on('error', (error) => {
                reject(error);
                this.emit('error', error);
            });

            this.port.on('close', () => {
                reject();
                this.emit('close');
            });

            this.port.on('open', () => {
                resolve(true);
                this.emit('open');
            });

            this.port.on('readable', () => {
                if (!this.port) return;

                const data = this.port.read();
                if (this.debug) {
                    console.log('Posnet: Data received <<<<<<<< ', data.toString());
                }

                if (data.toString('utf-8', 1, 4) === 'ERR') {
                    const errorCode: string = data.toString('utf-8', 6, 8);
                    if (errors[parseInt(errorCode)]) {
                        this.emit('error', new Error(errors[parseInt(errorCode)]));
                    } else {
                        this.emit('error', new Error(`Unknown error: ${errorCode}`));
                    }
                }
            })
        })
    }

    /**
     * @description Set header information for receipts and documents
     * @param { PosnetHeader } header - Header configuration object
     * @returns { Posnet }
     */
    setHeader(header: PosnetHeader): Posnet {
        const headerString = header.buildHeaderString();
        
        
        const headerBuffer = encode('mazovia', headerString);
        if (headerBuffer.length > 600) {
            throw new Error('Posnet: Header content exceeds maximum size of 600 bytes');
        }

        const bufferData: Array<Buffer> = [
            Buffer.from('hdrset', 'ascii'),
            Buffer.from([TAB]),
            Buffer.from('tx', 'ascii'),
            encode('mazovia', headerString),
            Buffer.from([TAB]),
            Buffer.from(`pr${header.testPrint ? '0' : '1'}`, 'ascii'),
            Buffer.from([TAB]),
        ];

        this.send(Buffer.concat(bufferData));

        if (this.debug) {
            console.log('Posnet: Setting header:', headerString);
            console.log('Posnet: Test print mode:', header.testPrint);
        }

        return this;
    }

    

    /**
     * @description Set header with simple parameters (convenience method)
     * @param companyName - Company name (required)
     * @param postalCode - Postal code in format NN-NNN (required)  
     * @param city - City name (required)
     * @param street - Street name (optional)
     * @param houseNumber - House number (optional)
     * @param testPrint - If true, only test print without saving
     * @returns { Posnet }
     */
    setSimpleHeader(
        companyName: string, 
        postalCode: string, 
        city: string, 
        street?: string, 
        houseNumber?: string,
        testPrint: boolean = false
    ): Posnet {
        const header = new PosnetHeader({
            companyName,
            postalCode,
            city,
            street,
            houseNumber,
            testPrint
        });

        return this.setHeader(header);
    }

    /**
     * @description Set service data using class (enhanced version)
     * @param { PosnetServiceData } serviceData - Service data configuration object
     * @returns { Posnet }
     */
    setServiceData(serviceData: PosnetServiceData): Posnet {
        const bufferData: Array<Buffer> = [
            Buffer.from('servicedataset', 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`ni${serviceData.serviceNip}`, 'ascii'),
            Buffer.from([TAB])
        ];

        this.send(Buffer.concat(bufferData));

        if (this.debug) {
            console.log('Posnet: Advanced service data set');
            console.log('Posnet: Service NIP:', serviceData.serviceNip);
        }

        return this;
    }

    /**
     * @description Get current service data from printer
     * @returns { Promise<string> } - Current service NIP
     */
    async getServiceData(): Promise<string> {
        const bufferData: Array<Buffer> = [
            Buffer.from('servicedataget', 'ascii'),
            Buffer.from([TAB])
        ];

        return new Promise((resolve, reject) => {
           
            const originalHandler = this.port?.listeners('readable')[0] as (...args: any[]) => void;
            
            
            const responseHandler = () => {
                if (!this.port) return;
                
                const data = this.port.read();
                if (data && data.toString('utf-8', 1, 15) === 'servicedataget') {
                    
                    const dataStr = data.toString('utf-8');
                    const niStart = dataStr.indexOf('ni') + 2;
                    const niEnd = dataStr.indexOf('\t', niStart);
                    
                    if (niStart > 1 && niEnd > niStart) {
                        const serviceNip = dataStr.substring(niStart, niEnd);
                        
                        
                        this.port?.removeListener('readable', responseHandler);
                        if (originalHandler) {
                            this.port?.on('readable', originalHandler);
                        }
                        
                        resolve(serviceNip);
                    } else {
                        reject(new Error('Posnet: Failed to parse service data response'));
                    }
                } else if (data?.toString('utf-8', 1, 4) === 'ERR') {
                    const errorCode = data.toString('utf-8', 6, 8);
                    reject(new Error(`Posnet: Error getting service data: ${errorCode}`));
                }
            };

            
            if (originalHandler) {
                this.port?.removeListener('readable', originalHandler);
            }
            this.port?.on('readable', responseHandler);

            
            this.send(Buffer.concat(bufferData));
            
            if (this.debug) {
                console.log('Posnet: Getting service data...');
            }

            
            setTimeout(() => {
                this.port?.removeListener('readable', responseHandler);
                if (originalHandler) {
                    this.port?.on('readable', originalHandler);
                }
                reject(new Error('Posnet: Timeout waiting for service data response'));
            }, 5000);
        });
    }

    /**
     * @description Fiscalize the printer with full configuration
     * @param { PosnetFiscalization } fiscalization - Fiscalization configuration object
     * @returns { Posnet }
     */
    fiscalize(fiscalization: PosnetFiscalization): Posnet {
        const params = fiscalization.buildCommandParams();
        
        const bufferData: Array<Buffer> = [
            Buffer.from('fiscalize', 'ascii'),
            Buffer.from([TAB])
        ];

        // Add all parameters to the command
        Object.entries(params).forEach(([key, value]) => {
            bufferData.push(Buffer.from(`${key}${value}`, 'ascii'));
            bufferData.push(Buffer.from([TAB]));
        });

        this.send(Buffer.concat(bufferData));

        if (this.debug) {
            console.log('Posnet: Fiscalization command sent');
            console.log('Posnet: NIP:', fiscalization.nip);
            console.log('Posnet: Parameters:', params);
            console.log('Posnet: Service switch confirmation required on the printer!');
        }

        return this;
    }

    /**
     * @description Quick fiscalization with minimal parameters
     * @param nip - NIP number (10 digits, required)
     * @param dailyCounter - Receipt counter type (optional, default: true for daily)
     * @param registrationNumber - Registration number (optional)
     * @returns { Posnet }
     */
    quickFiscalize(
        nip: string, 
        dailyCounter: boolean = true, 
        registrationNumber?: string
    ): Posnet {
        const fiscalization = new PosnetFiscalization({
            nip,
            dailyCounter,
            registrationNumber,
            currentDateTime: new Date(), // Use current date/time
            printReport: true,           // Print fiscalization report
            usageType: 1,               // Permanent usage
            ownershipType: 1            // Own device
        });

        return this.fiscalize(fiscalization);
    }

    /**
     * @description Full fiscalization with all parameters
     * @param nip - NIP number (10 digits, required)
     * @param options - Additional fiscalization options
     * @returns { Posnet }
     */
    fullFiscalize(
        nip: string,
        options: {
            dailyCounter?: boolean;
            registrationNumber?: string;
            currentDateTime?: Date;
            printReport?: boolean;
            usageType?: number;
            ownershipType?: number;
        } = {}
    ): Posnet {
        const fiscalization = new PosnetFiscalization({
            nip,
            dailyCounter: options.dailyCounter,
            registrationNumber: options.registrationNumber,
            currentDateTime: options.currentDateTime || new Date(),
            printReport: options.printReport ?? true,
            usageType: options.usageType,
            ownershipType: options.ownershipType
        });

        return this.fiscalize(fiscalization);
    }

    /**
    * @description Setting the buyer's NIP to print on the receipt
    * The command can be sent at any time after the start of a check and before the end of the check
    * @param { PosnetTrnipset } trnipset - Buyer's NIP configuration
    * @returns { Posnet }
    */
    setTrnipset(trnipset: PosnetTrnipset): Posnet {
        if (!this.transactionInited) {
            throw new Error('Posnet: Transaction is not initiated. Call initTransaction() first.');
        }

        const params = trnipset.buildCommandParams();
        const bufferData: Array<Buffer> = [
            Buffer.from('trnipset', 'ascii'),
            Buffer.from([TAB])
        ];

        
        params.forEach(param => {
            bufferData.push(Buffer.from(param, 'ascii'));
            bufferData.push(Buffer.from([TAB]));
        });

        this.send(Buffer.concat(bufferData));

        if (this.debug) {
            console.log('Posnet: Setting buyer NIP:', trnipset.ni);
            console.log('Posnet: Highlighted:', trnipset.dw ?? true);
            if (trnipset.ds) {
                console.log('Posnet: Custom description:', trnipset.ds);
            }
        }

        return this;
    }
   
    /**
    * @description Quick setup of buyer's NIP with minimal parameters
    * @param ni - Buyer's NIP (mandatory)
    * @param highlighted - Print highlighted (default: true)
    * @param description - Description before NIP (optional)
    * @returns { Posnet }
    */
    setSimpleTrnipset(ni: string, highlighted?: boolean, description?: string): Posnet {
        const trnipsetConfig = new PosnetTrnipset({
            ni,
            dw: highlighted,
            ds: description
        });

        return this.setTrnipset(trnipsetConfig);
    }



    /**
     * @description Start form for non-fiscal print
     * @returns { Posnet }
     */
    startForm(): Posnet {
        this.send(
            Buffer.concat([
                Buffer.from('formstart', 'ascii'),
                Buffer.from([TAB]),
                Buffer.from(FMT, 'ascii'),
                Buffer.from([TAB]),
                Buffer.from('fh75', 'ascii'),
                Buffer.from([TAB])
            ])
        )
        this.formStarted = true;

        return this;
    }

    /**
     * @description non-fiscal form end
     * @returns {Posnet}
     */
    endForm(): Posnet {
        this.send(
            Buffer.concat([
                Buffer.from('formend', 'ascii'),
                Buffer.from([TAB]),
                Buffer.from(FMT, 'ascii'),
                Buffer.from([TAB])
            ])
        )
        this.formStarted = false;

        return this;
    }

    /**
     * @description Print barcode. Form should be started
     * @param barcode 
     * @returns 
     */
    printBarcode(barcode: string): Posnet {
        if (!this.formStarted) throw Error('Form is not started');
        this.send(
            Buffer.concat([
                Buffer.from('formbarcode', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from('fn200', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from(`bc${barcode}`, 'ascii'),
                Buffer.from([TAB]),
            ])
        );

        return this;
    }


    /**
     * @description Print dots line. Form should be started
     * @returns { Posnet }
     */
    printDotLine(): Posnet {
        if (!this.formStarted) throw Error('Form is not started');
        this.send(
            Buffer.concat([
                Buffer.from('formcmd', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from('fn200', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from('cm1', 'ascii'),
                Buffer.from([TAB]),
            ])
        );

        return this;
    }

    printPromoDiscount(discount: PosnetPromoDiscount): Posnet {
        if (!this.transactionInited) throw Error('Transaction is not inited');
        this.send(
            Buffer.concat([
                Buffer.from('trdiscntpromo', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from(`rw${discount.value * 100}`, 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from(`vt${discount.vat}`, 'ascii'),
                Buffer.from([TAB]), 
                encode('mazovia', `na${discount.name}`),
                //Buffer.from(`na${discount.name}`, 'ascii'),
                Buffer.from([TAB]), 
            ])
        );
        return this;
    }

    printDiscountVat(discount: PosnetDiscountVat): Posnet {
        if (!this.transactionInited) throw Error('Transaction is not inited');
        const data = [
            Buffer.from('trdiscntvat', 'ascii'),
            Buffer.from([TAB]), 
            Buffer.from(`vt${discount.vat}`, 'ascii'),
            Buffer.from([TAB]), 
            Buffer.from(`na${discount.name}`, 'ascii'),
            Buffer.from([TAB]), 
        ];

        if (discount.valueInPercent) {
            data.push(Buffer.from(`rp${discount.value}`, 'ascii'));
            data.push(Buffer.from([TAB]));
        } else {
            data.push(Buffer.from(`rw${discount.value * 100}`, 'ascii'));
            data.push(Buffer.from([TAB]));
        }

        this.send(
            Buffer.concat(data)
        );

        return this;
    }

    /**
     * @description Print text. Form should be started
     * @param {string} text 
     * @returns 
     */
    printText(text: string): Posnet {
        if (!this.formStarted) throw Error('Form is not started');
        this.send(
            Buffer.concat([
                Buffer.from('formline', 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from(FMT, 'ascii'),
                Buffer.from([TAB]), 
                Buffer.from('fl664', 'ascii'),
                Buffer.from([TAB]),
                Buffer.from('s1', 'ascii'),
                encode('mazovia', text),
                //Buffer.from(text, 'ascii'),
                Buffer.from([LF]),
                Buffer.from([TAB]),
            ])
        );

        return this;
    }


    /**
     * @description Print payment for transaction.
     * @param { PosnetPayment } payment
     * @returns { Posnet }
     */
    printPayment(payment: PosnetPayment): Posnet {
        if (!this.transactionInited) throw Error('Transaction is not inited');

        const bufferData: Array<Buffer> = [
            Buffer.from('trpayment', 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`ty${payment.type}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`wa${payment.amount * 100}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from('re0', 'ascii'),
            Buffer.from([TAB]),
        ];

        this.send(Buffer.concat(bufferData));

        return this;
    }

    /**
     * @description Print change
     * @param {PosnetChange} change 
     * @returns 
     */
    printChange(change: PosnetChange) {
        if (!this.transactionInited) throw Error('Transaction is not inited');

        const bufferData: Array<Buffer> = [
            Buffer.from('trpayment', 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`ty${change.type}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`wa${change.amount * 100}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from('re1', 'ascii'),
            Buffer.from([TAB]),
        ];
        this.send(Buffer.concat(bufferData));

        return this;
    }

    /**
     * @description End of transaction.
     * @param {PosnetEndTransaction} transaction
     * @returns {Posnet}
     */
    endTransaction(transaction: PosnetEndTransaction): Posnet {
        if (!this.transactionInited) throw Error('Transaction is not inited');

        const bufferData: Array<Buffer> = [
            Buffer.from('trend', 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`to${transaction.subtotal * 100}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`re${transaction.change * 100}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`fp${transaction.paid * 100}`, 'ascii'),
            Buffer.from([TAB]),
        ];

        this.send(Buffer.concat(bufferData));

        return this;
    }

    /**
     * @description Print item on receipt. Should be used after initTransaction()
     * @param { PosnetItem } item
     * @returns { Posnet }
     */
    printItem(item: PosnetItem): Posnet {
        if (!this.transactionInited) throw Error('Transaction is not inited');
        if (item.name == undefined) throw Error('Posnet: Item name is required');
        if (item.vat == undefined) throw Error('Posnet: Item vat is required');
        if (item.price == undefined) throw Error('Posnet: Item name is required');
        if (item.discountType && !item.discountName) {
            throw Error('Posnet: Item discount name is required when discount type is set');
        }

        if (item.discountType && !(item.amountDiscount || item.percentDiscount)) {
            throw Error('Posnet: Item discount amount or percent is required when discount type is set');
        }

        const bufferData: Array<Buffer> = [
            Buffer.from('trline', 'ascii'),
            Buffer.from([TAB]),
            encode('mazovia', `na${item.name}`),
            //Buffer.from(`na${item.name}`, 'utf-8'),
            Buffer.from([TAB]),
            Buffer.from(`vt${item.vat}`, 'ascii'),
            Buffer.from([TAB]),
            Buffer.from(`pr${item.price * 100}`, 'ascii'),
            Buffer.from([TAB]),
        ];
        
        if (item.discountType) bufferData.push(Buffer.from(`rd${item.discountType === null ? true : item.discountType}`, 'ascii'), Buffer.from([TAB]))
        if (item.cancellationFlag) bufferData.push(Buffer.from(`st${item.cancellationFlag}`, 'ascii'), Buffer.from([TAB]))
        if (item.totalAmount) bufferData.push(Buffer.from(`wa${item.totalAmount}`, 'ascii'), Buffer.from([TAB]))
        if (item.qty) bufferData.push(Buffer.from(`il${item.qty}`, 'ascii'), Buffer.from([TAB]))
        if (item.unit) bufferData.push(Buffer.from(`jm${item.unit}`, 'ascii'), Buffer.from([TAB]))
        if (item.discountName) bufferData.push(Buffer.from(`rn${item.discountName}`, 'ascii'), Buffer.from([TAB]))
        if (item.amountDiscount) bufferData.push(Buffer.from(`rp${item.amountDiscount}`, 'ascii'), Buffer.from([TAB]))
        if (item.percentDiscount) bufferData.push(Buffer.from(`rw${item.percentDiscount}`, 'ascii'), Buffer.from([TAB]))
        this.send(Buffer.concat(bufferData))

        return this;
    }

    /**
     * @description Transaction initialization. Should be used firstly.
     * @returns { Posnet }
     */
    initTransaction(): Posnet {
        this.cancel();
        this.send(
            Buffer.concat([
                Buffer.from('trinit', 'ascii'),
                Buffer.from([TAB]),
                Buffer.from('bm0', 'ascii'),
                Buffer.from([TAB]),
            ])
        )
        this.transactionInited = true;

        return this;
    }

    /**
     * @description Prints the dayly report
     * @param {string} date - Date in format YYYY-MM-DD. Today by default.
     * @return {Posnet}
     */
    daylyReport(date: string = dayjs().format('YYYY-MM-DD')): Posnet {
        this.send(
            Buffer.concat([
                Buffer.from('dailyrep', 'ascii'),
                Buffer.from([TAB]),
                Buffer.from(`da${date}`, 'ascii'),
                Buffer.from([TAB]),
            ])
        )

        return this;
    }

    /**
     * @description cancel previous transaction. If no transaction is in progress, nothing happens. Should be used before printing new form.
     * @returns {Posnet}
     */
    cancel(): Posnet {
        this.send(
            Buffer.concat([
                Buffer.from('prncancel', 'ascii'),
                Buffer.from([TAB])
            ])
        )
        this.transactionInited = false;

        return this;
    }

    /**
     * @description Prepare and send data to serial port
     * @param { Buffer } data 
     */
    send(data: Buffer) {
        if (!this.port) throw Error('Port is not open');

        const crc = crc16_ccitt(data);
        const buffer = Buffer.concat([
            Buffer.from([STX]),
            data,
            Buffer.from('#', 'ascii'),
            Buffer.from(crc.toString(16), 'ascii'),
            Buffer.from([ETX])
        ]);

        if (this.debug) {
            console.log('Posnet: Data send >>>>>>> : ', buffer.toString('utf-8'));
        }

        this.port.write(buffer);
    }

    /**
     * @description Create promise to make module sync
     * @param { Buffer } buffer
     * @returns {Promise<void>}
     */
    getPromise(data: Buffer): Promise<any> {
        return new Promise((resolve, reject) => {
            if (!this.port) throw Error('Port is not open');

            this.port.write(data)
            this.port.drain(() => {
                resolve(true);
            })
        })
    }

    /**
     * @description Close serial port
     * @returns { Posnet }
     */
    close(): Posnet {
        if (this.port !== undefined) {
            this.port.close();
        }

        return this;
    }
}
