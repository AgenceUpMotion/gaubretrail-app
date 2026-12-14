import React, { useState } from 'react';
export default function Activate({token, activate}) {
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  async function submit(event) {
    event.preventDefault();
    const data=Object.fromEntries(new window.FormData(event.currentTarget));
    setBusy(true);
    try {await activate({...data,token}); location.replace('/?admin=1');}
    catch(e){setError(e.message);setBusy(false);}
  }
  return <main className="club-setup"><span className="eyebrow">ESPACE ASSOCIATION</span>
    <h1>Préparez votre première édition</h1>
    {!token?<p>Utilisez le lien d’activation envoyé par votre contact.</p>:
    <form className="org-form" onSubmit={submit}><fieldset disabled={busy}>
      <legend>Votre association</legend>
      <label>Nom public<input required name="name" maxLength={100}/></label>
      <label>Adresse de contact publique<input required type="email" name="contact" maxLength={100}/></label>
      <label>Nom de l’événement<input required name="event" maxLength={100}/></label>
      <label>Lieu de départ<input required name="site" maxLength={100}/></label>
      <div className="org-form-grid"><label>Date<input required type="date" name="date"/></label>
      <label>Saison<select name="season"><option value="summer">Été</option><option value="winter">Hiver</option></select></label></div>
      <legend>Compte administrateur</legend>
      <label>Identifiant en minuscules<input required autoComplete="username" name="username" pattern="[a-z0-9._+@\\-]{3,100}"/></label>
      <label>Mot de passe · 12 caractères minimum<input required type="password" autoComplete="new-password" name="password" minLength={12} maxLength={256}/></label>
      <p>Les candidatures restent fermées jusqu’à votre décision d’ouverture.</p>
      <button className="primary-button">Créer mon espace</button></fieldset>
      {error&&<p role="alert">{error}</p>}</form>}
    </main>;
}
