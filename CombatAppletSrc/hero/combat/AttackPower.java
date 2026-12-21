package hero.combat;
import hero.*;
/** Class representing an attack power.     So far this is restricted to
 * Energy Blast.    
 * @see Attack  
 * @author George Ruban gruban@geocities.com
 * @version 0.1 6/9/97 */
public class AttackPower extends ActionPower
{   
    /** The number of normal dice rolled for damage. */
    public float damageClass;
    
    /** The defense this attack works against.
     * @see DefensePower#defense */
    public int defense;
    
    /** The defensive combat value this attack rolls against to hit.
     * This is usually Attack.TARGET_DCV, mental attacks use
     * Attack.TARGET_ECV, Area Effect Attacks Attack.TARGET_HEX.  
     * @see Attack#target */
    public int target = Attack.TARGET_DCV;
    
    /** True if this attack power does Killing, as opposed to Normal, damage. */
    public boolean isKilling;
    
    /** True if this attack power only does STUN, and no BODY damage. */
    public boolean isStunOnly;

    /** True if this attack power does not do any knockback. */
    public boolean noKnockback;
    
    /** Maximum hexes distance the attack can do damage at. 
     * Integer.MAX_VALUE for Line-Of-Sight attacks. */
    public int range;
    
    /** True if the attack takes no range penalty "to hit." */
    public boolean noRangeMod;
    
    /** Default attack power, against Physical Defense. */
    public AttackPower(String name)
    {
        this.name = name;
    }
    
    
    /** Returns the most obvious <EM>attack</EM> implied by the power. */
    public Action getAction()
    {
        Attack a = new Attack(name, damageClass, enduranceCost);
        a.copy(super.getAction());
        a.defense = defense;
        a.target = target;
        a.isKilling = isKilling;
        a.isStunOnly = isStunOnly;
        a.range = range;
        a.noRangeMod = noRangeMod;
        a.noKnockback = noKnockback;
        return (Action)a;
    }
    
    /** Makes a deep copy of this power. */
    public Object clone()
    {
        AttackPower p = new AttackPower(name);
        p.copy(this);
        return p;
    }
    
    /** Copies another power into this one. */
    public void copy(AttackPower p)
    {
        super.copy(p);
        damageClass = p.damageClass;
        defense = p.defense;
        target = p.target;
        isKilling = p.isKilling;
        isStunOnly = p.isStunOnly;
        range = p.range;
        noRangeMod = p.noRangeMod;
        noKnockback = p.noKnockback;
    } 
}







