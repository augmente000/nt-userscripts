import { runNewTeam } from './sites/new-team';
import { runOrpheus } from './sites/orpheus';
import { runRedacted } from './sites/redacted';
import { runRuTracker } from './sites/rutracker';

switch (window.location.hostname) {
    case 'rutracker.org':
        runRuTracker();
        break;
    case 'new-team.org':
    case 'new-team.me':
        runNewTeam();
        break;
    case 'orpheus.network':
        runOrpheus();
        break;
    case 'redacted.sh':
        runRedacted();
        break;
}
