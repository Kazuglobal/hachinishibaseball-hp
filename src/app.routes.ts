import { Routes } from '@angular/router';
import { HomeComponent } from './components/home/home.component';
import { AboutComponent } from './components/about/about.component';
import { SupportComponent } from './components/support/support.component';
import { MatchResultsComponent } from './components/match-results/match-results.component';
import { ActivityDetailComponent } from './components/activity-detail/activity-detail.component';
import { ActivitiesListComponent } from './components/activities-list/activities-list.component';
import { AlumniActivitiesComponent } from './components/alumni-activities/alumni-activities.component';
import { ContactComponent } from './components/contact/contact.component';
import { PrivacyPolicyComponent } from './components/privacy-policy/privacy-policy.component';
import { AlumniVoiceDetailComponent } from './components/alumni-voice-detail/alumni-voice-detail.component';
import { CheerTippingComponent } from './components/cheer-tipping/cheer-tipping.component';
import { SponsorsComponent } from './components/sponsors/sponsors.component';

export const routes: Routes = [
    { path: '', component: HomeComponent, pathMatch: 'full' },
    { path: 'about', component: AboutComponent },
    { path: 'match-results', component: MatchResultsComponent },
    { path: 'support', component: SupportComponent },
    { path: 'cheer', component: CheerTippingComponent },
    { path: 'sponsors', component: SponsorsComponent },
    { path: 'contact', component: ContactComponent },
    { path: 'activities', component: ActivitiesListComponent },
    { path: 'activity/:id', component: ActivityDetailComponent },
    { path: 'alumni-activities', component: AlumniActivitiesComponent },
    { path: 'alumni-voice/:id', component: AlumniVoiceDetailComponent },
    { path: 'privacy-policy', component: PrivacyPolicyComponent },
    { path: 'game', loadComponent: () => import('./components/game-center/game-center.component').then(m => m.GameCenterComponent) },
    { path: 'game/match', data: { immersiveGame: true }, loadComponent: () => import('./components/game-center/games/match/match.component').then(m => m.MatchComponent) },
    { path: 'game/homerun', data: { immersiveGame: true }, loadComponent: () => import('./components/game-center/games/homerun-challenge/homerun-challenge.component').then(m => m.HomerunChallengeComponent) },
    { path: 'game/pitching', data: { immersiveGame: true }, loadComponent: () => import('./components/game-center/games/strike-pitching/strike-pitching.component').then(m => m.StrikePitchingComponent) },
    { path: 'game/catch', data: { immersiveGame: true }, loadComponent: () => import('./components/game-center/games/catch-fly/catch-fly.component').then(m => m.CatchFlyComponent) },
    { path: '**', redirectTo: '' }
];
