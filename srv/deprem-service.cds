using { deprem as db } from '../db/data-model';

service DepremService {
    entity SonDepremler as projection on db.Deprem;

    function filterDepremler(start: String, end: String, province: String)
        returns array of {
            eventID   : String;
            location  : String;
            magnitude : Decimal(4,2);
            depth     : Decimal(5,2);
            date      : String;
            latitude  : String;
            longitude : String;
            province  : String;
        };
}